using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SaBai.API.FaceRecognition;
using SaBai.Import.Importing;
using SaBai.Import.Upstream;

namespace SaBai.Import;

/// <summary>
/// <c>sabai-import data|media|all [options]</c>: backfills a SaBai database from project-sabai,
/// either a running deployment through its read-only tRPC queries or its Postgres database in a
/// read-only transaction, then copies photos, faces and files. See README.md.
/// </summary>
public static class ImportCli
{
    public const string UpstreamUrlVariable = "SABAI_IMPORT_UPSTREAM_URL";
    public const string CloudinaryPrefixVariable = "SABAI_IMPORT_CLOUDINARY_URL_PREFIX";
    public const string UpstreamDatabaseVariable = "SABAI_IMPORT_UPSTREAM_DB";
    public const string UpstreamFilesS3Variable = "SABAI_IMPORT_UPSTREAM_FILES_S3";

    public static async Task<int> Main(string[] args)
    {
        ImportOptions options;
        try
        {
            options = ImportOptions.Parse(args);
        }
        catch (ArgumentException ex)
        {
            Console.Error.WriteLine(ex.Message);
            Console.Error.WriteLine();
            Console.Error.WriteLine(ImportOptions.Usage);
            return 64;
        }

        if (options.Help)
        {
            Console.WriteLine(ImportOptions.Usage);
            return 0;
        }

        using var cts = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cts.Cancel();
        };

        try
        {
            return await RunAsync(options, cts.Token);
        }
        catch (Exception ex) when (ex is UpstreamCredentialException or ReadOnlyViolationException or UpstreamException
            or UpstreamDatabaseException or ImportSetupException)
        {
            Console.Error.WriteLine($"Import stopped: {ex.Message}");
            return 1;
        }
        catch (OperationCanceledException) when (cts.IsCancellationRequested)
        {
            Console.Error.WriteLine("Import cancelled. Re-run to continue: it is idempotent.");
            return 130;
        }
    }

    public static async Task<int> RunAsync(ImportOptions options, CancellationToken ct)
    {
        // Photos (Cloudinary) are downloaded the same way whatever the source.
        using var downloader = new MediaDownloader(options.UpstreamUrl, options.Concurrency, options.MaxAttempts);
        using var database = options.UpstreamDatabase is { } connectionString
            ? new DatabaseUpstreamSource(connectionString, options.UpstreamFilesS3)
            : null;
        using var client = database is null ? CreateClient(options) : null;
        IUpstreamSource source = database ?? (IUpstreamSource)new TrpcUpstreamSource(client!, downloader);

        Console.WriteLine($"Upstream: {source.Description}");
        Console.WriteLine(options.DryRun ? "Dry run: nothing will be written to SaBai." : "Writing to SaBai.");

        // --verbose: every SQL statement sent to SaBai, with its duration (parameter values are not logged).
        using var host = ImportServices.Build(
            options.ConfigurationArgs,
            options.Verbose
                ? new Dictionary<string, string?> { ["Logging:LogLevel:Microsoft.EntityFrameworkCore.Database.Command"] = "Information" }
                : null
        );
        await EnsureDatabaseReadyAsync(host.Services, ct);
        var failures = 0;

        if (options.Command is "data" or "all")
        {
            var report = new ImportReport();
            var snapshot = await source.FetchSnapshotAsync(Console.WriteLine, ct);
            Console.WriteLine(options.DryRun ? "Checking against SaBai (dry run)..." : "Writing to SaBai...");
            await new DataImporter(host.Services, report, options.DryRun, Console.WriteLine).RunAsync(snapshot, ct);
            Console.WriteLine(report.Render(options.DryRun ? "Data (dry run: would be)" : "Data"));
            failures += report.FailureCount;
        }

        if (options.Command is "media" or "all")
        {
            var includeFiles = !options.SkipFiles && source.CanReadFiles;
            if (!options.SkipFiles && !source.CanReadFiles)
            {
                Console.WriteLine($"Patient files are skipped: give upstream's files bucket with --upstream-files-s3 or {UpstreamFilesS3Variable}.");
            }

            if (database is not null && options.CloudinaryUrlPrefix is null)
            {
                Console.WriteLine(
                    $"Patient photos and faces are skipped: the database has no photo URLs; give --cloudinary-url-prefix or {CloudinaryPrefixVariable}."
                );
            }

            var report = new ImportReport();
            var embedder = new AnalyzerFaceEmbedder(host.Services.GetRequiredService<FaceAnalyzer>());
            var media = new MediaImporter(
                host.Services,
                source,
                downloader,
                embedder,
                report,
                new MediaOptions(
                    options.DryRun,
                    options.Concurrency,
                    options.AssumeFaceConsent,
                    includeFiles,
                    options.CloudinaryUrlPrefix,
                    options.SkipFaces
                ),
                Console.WriteLine
            );
            await media.RunAsync(ct);
            Console.WriteLine(report.Render(options.DryRun ? "Media (dry run: would be)" : "Media"));
            failures += report.FailureCount;
        }

        if (source.Summary is { } summary)
        {
            Console.WriteLine(summary);
        }

        return failures == 0 ? 0 : 2;
    }

    private static UpstreamClient CreateClient(ImportOptions options)
    {
        var credential = options.CookieFile is { } file
            ? UpstreamCredential.FromFile(file, options.MinimumTokenLifetime)
            : UpstreamCredential.FromEnvironment(options.MinimumTokenLifetime);
        Console.WriteLine($"Upstream session: {credential}");
        // Fail before reading anything when the session is already too close to expiring.
        credential.CookieHeaderForRequest();
        return new UpstreamClient(options.UpstreamUrl!, credential, options.Concurrency, options.MaxAttempts);
    }

    /// <summary>The import writes into an existing, migrated SaBai database; it never migrates it.</summary>
    private static async Task EnsureDatabaseReadyAsync(IServiceProvider services, CancellationToken ct)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SaBai.API.Data.AppDbContext>();
        var target = new Npgsql.NpgsqlConnectionStringBuilder(db.Database.GetConnectionString());
        Console.WriteLine($"SaBai database: Postgres {target.Host}:{target.Port}/{target.Database}; connecting...");
        var clock = System.Diagnostics.Stopwatch.StartNew();
        if (!await db.Database.CanConnectAsync(ct))
        {
            throw new ImportSetupException("Cannot connect to the SaBai database (ConnectionStrings:sabai).");
        }

        var pending = (await db.Database.GetPendingMigrationsAsync(ct)).ToList();
        if (pending.Count > 0)
        {
            throw new ImportSetupException(
                $"The SaBai database is missing {pending.Count} migration(s). Start the SaBai API once (it migrates on start), then re-run."
            );
        }

        // One more query, timed: the data phase costs a few round trips per 1000 rows, so a slow
        // link shows up here first.
        var before = clock.Elapsed;
        await db.Database.CanConnectAsync(ct);
        Console.WriteLine($"  connected and migrated ({(clock.Elapsed - before).TotalMilliseconds:0} ms per round trip)");
    }
}

public sealed class ImportSetupException(string message) : Exception(message);

public sealed record ImportOptions
{
    public const string Usage =
        """
        Usage: sabai-import <data|media|all> [options] [--Config:Key=Value ...]

          data    Read every upstream record and upsert it into SaBai.
          media   Store upstream patient photos (Cloudinary), enrol faces, copy patient files.
          all     data, then media.

        Upstream (give exactly one):
          --upstream-url <url>        project-sabai site, read through its tRPC queries, e.g.
                                      https://sabai.example.org (or SABAI_IMPORT_UPSTREAM_URL)
          --upstream-db <conn>        project-sabai's Postgres database, read in read-only
                                      transactions, e.g. 'Host=...;Database=postgres;Username=postgres;
                                      Password=...;SSL Mode=Require' (or SABAI_IMPORT_UPSTREAM_DB,
                                      preferred: arguments are visible to other local users)
          --upstream-files-s3 <conn>  with --upstream-db, media: upstream's files bucket,
                                      'Endpoint=...;AccessKey=...;SecretKey=...;Bucket=...;Region=...'
                                      (or SABAI_IMPORT_UPSTREAM_FILES_S3). Without it files are skipped.

        Options:
          --cookie-file <path>        --upstream-url: read the session cookie from this file instead of
                                      SABAI_IMPORT_UPSTREAM_COOKIE (re-read when it nears expiry)
          --min-token-minutes <n>     stop when the session has less than n minutes left (default 5, min 3)
          --concurrency <n>           requests in flight at once (default 4)
          --retries <n>               attempts per GET on network errors / 5xx / 429 (default 4)
          --dry-run                   fetch and map everything, write nothing to SaBai
          --verbose                   also log every SQL statement sent to SaBai and how long it took
          --assume-face-consent <enrolled|all>
                                      media: record a biometric consent (labelled as imported) and enrol
                                      the face for patients who have no consent record in SaBai:
                                      'enrolled' = those upstream had enrolled in face search,
                                      'all' = every imported patient with a photo
          --skip-faces                media: store photos but do not enrol faces (Qdrant is not reachable
                                      from here); an admin then re-indexes faces from the SaBai app
          --skip-files                media: do not copy patient files
          --cloudinary-url-prefix <p> media: build photo URLs as <p>/<patientImagePublicId> instead of
                                      using upstream's patientImageUrl (or SABAI_IMPORT_CLOUDINARY_URL_PREFIX).
                                      Required for photos with --upstream-db.
          -h, --help

        SaBai is configured like the API: ConnectionStrings__sabai, ConnectionStrings__fs-sabai,
        ConnectionStrings__qdrant and FaceRecognition__* environment variables, or the same keys as
        --ConnectionStrings:sabai=... arguments.
        """;

    public string Command { get; init; } = "";
    /// <summary>The upstream site (tRPC source); null with <see cref="UpstreamDatabase"/>.</summary>
    public Uri? UpstreamUrl { get; init; }

    /// <summary>Upstream's Postgres connection string (database source).</summary>
    public string? UpstreamDatabase { get; init; }

    /// <summary>Upstream's files bucket, for the database source.</summary>
    public UpstreamFilesBucket? UpstreamFilesS3 { get; init; }
    public string? CookieFile { get; init; }
    public TimeSpan MinimumTokenLifetime { get; init; } = TimeSpan.FromMinutes(5);
    public int Concurrency { get; init; } = 4;
    public int MaxAttempts { get; init; } = 4;
    public bool DryRun { get; init; }
    public bool Verbose { get; init; }
    public bool SkipFiles { get; init; }
    public bool SkipFaces { get; init; }
    public AssumedFaceConsent AssumeFaceConsent { get; init; }
    public string? CloudinaryUrlPrefix { get; init; }
    public bool Help { get; init; }
    public string[] ConfigurationArgs { get; init; } = [];

    public static ImportOptions Parse(string[] args)
    {
        string? command = null;
        string? url = Environment.GetEnvironmentVariable(ImportCli.UpstreamUrlVariable);
        string? cookieFile = null;
        string? prefix = Environment.GetEnvironmentVariable(ImportCli.CloudinaryPrefixVariable);
        string? database = Environment.GetEnvironmentVariable(ImportCli.UpstreamDatabaseVariable);
        string? filesS3 = Environment.GetEnvironmentVariable(ImportCli.UpstreamFilesS3Variable);
        bool urlArgument = false, databaseArgument = false;
        int minutes = 5, concurrency = 4, attempts = 4;
        var consent = AssumedFaceConsent.None;
        bool dryRun = false, skipFiles = false, skipFaces = false, help = false, verbose = false;
        var config = new List<string>();

        for (var i = 0; i < args.Length; i++)
        {
            var arg = args[i];
            string Next() => i + 1 < args.Length ? args[++i] : throw new ArgumentException($"{arg} needs a value.");
            int NextInt(int min) =>
                int.TryParse(Next(), out var n) && n >= min ? n : throw new ArgumentException($"{arg} needs a number >= {min}.");

            switch (arg)
            {
                case "-h" or "--help":
                    help = true;
                    break;
                case "--upstream-url":
                    url = Next();
                    urlArgument = true;
                    break;
                case "--upstream-db":
                    database = Next();
                    databaseArgument = true;
                    break;
                case "--upstream-files-s3":
                    filesS3 = Next();
                    break;
                case "--cookie-file":
                    cookieFile = Next();
                    break;
                case "--min-token-minutes":
                    minutes = NextInt(3);
                    break;
                case "--concurrency":
                    concurrency = NextInt(1);
                    break;
                case "--retries":
                    attempts = NextInt(1);
                    break;
                case "--dry-run":
                    dryRun = true;
                    break;
                case "--verbose":
                    verbose = true;
                    break;
                case "--skip-files":
                    skipFiles = true;
                    break;
                case "--assume-face-consent":
                    consent = Next() switch
                    {
                        "enrolled" => AssumedFaceConsent.UpstreamEnrolled,
                        "all" => AssumedFaceConsent.All,
                        _ => throw new ArgumentException("--assume-face-consent needs 'enrolled' or 'all'."),
                    };
                    break;
                case "--record-upstream-face-consent":
                    throw new ArgumentException("--record-upstream-face-consent is now --assume-face-consent enrolled.");
                case "--skip-faces":
                    skipFaces = true;
                    break;
                case "--cloudinary-url-prefix":
                    prefix = Next();
                    break;
                case "data" or "media" or "all" when command is null:
                    command = arg;
                    break;
                default:
                    if (arg.StartsWith("--", StringComparison.Ordinal) && arg.Contains('=') && arg.Contains(':'))
                    {
                        config.Add(arg); // .NET configuration, e.g. --ConnectionStrings:sabai=...
                        break;
                    }

                    throw new ArgumentException($"Unknown argument '{arg}'.");
            }
        }

        if (help)
        {
            return new ImportOptions { Help = true };
        }

        if (command is null)
        {
            throw new ArgumentException("Choose a command: data, media or all.");
        }

        // An argument wins over the other source's environment variable; two arguments, or two
        // variables and no argument, are ambiguous.
        var useDatabase = !string.IsNullOrWhiteSpace(database) && (databaseArgument || !urlArgument);
        var useUrl = !string.IsNullOrWhiteSpace(url) && (urlArgument || !databaseArgument);
        if (useDatabase && useUrl)
        {
            throw new ArgumentException(
                $"Give one upstream: --upstream-url ({ImportCli.UpstreamUrlVariable}) or --upstream-db ({ImportCli.UpstreamDatabaseVariable}), not both."
            );
        }

        Uri? upstreamUrl = null;
        if (useUrl)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out upstreamUrl) || upstreamUrl.Scheme is not ("https" or "http"))
            {
                throw new ArgumentException("--upstream-url must be an absolute http(s) URL.");
            }
        }
        else if (!useDatabase)
        {
            throw new ArgumentException(
                $"Give the upstream site with --upstream-url ({ImportCli.UpstreamUrlVariable}) or its database with --upstream-db ({ImportCli.UpstreamDatabaseVariable})."
            );
        }

        if (useDatabase)
        {
            try
            {
                _ = new Npgsql.NpgsqlConnectionStringBuilder(database);
            }
            catch (ArgumentException ex)
            {
                throw new ArgumentException($"--upstream-db is not a valid Postgres connection string: {ex.Message}");
            }
        }

        UpstreamFilesBucket? bucket = null;
        if (!string.IsNullOrWhiteSpace(filesS3))
        {
            if (!useDatabase)
            {
                throw new ArgumentException("--upstream-files-s3 is only used with --upstream-db (the tRPC source gets presigned links).");
            }

            bucket = UpstreamFilesBucket.Parse(filesS3);
        }

        return new ImportOptions
        {
            Command = command,
            UpstreamUrl = upstreamUrl,
            UpstreamDatabase = useDatabase ? database : null,
            UpstreamFilesS3 = bucket,
            CookieFile = cookieFile,
            MinimumTokenLifetime = TimeSpan.FromMinutes(minutes),
            Concurrency = concurrency,
            MaxAttempts = attempts,
            DryRun = dryRun,
            Verbose = verbose,
            SkipFiles = skipFiles,
            SkipFaces = skipFaces,
            AssumeFaceConsent = consent,
            CloudinaryUrlPrefix = string.IsNullOrWhiteSpace(prefix) ? null : prefix,
            ConfigurationArgs = [.. config],
        };
    }
}
