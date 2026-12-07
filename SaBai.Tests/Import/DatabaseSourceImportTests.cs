using SaBai.API.Sync;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Npgsql;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;
using SaBai.Import;
using SaBai.Import.Importing;
using SaBai.Import.Upstream;
using SaBai.Tests.Support;
using Ids = SaBai.API.Sync.DeterministicIds;

namespace SaBai.Tests.Import;

/// <summary>
/// Runs the import from an upstream <em>database</em>: project-sabai's schema
/// (<c>Fixtures/upstream-database-schema.sql</c>, from a pg_dump of an upstream project) and rows
/// (<c>upstream-database-seed.sql</c>) in a database of its own on the test stack's Postgres
/// server, the upstream files bucket in the test RustFS, photos from the fake image host. The
/// SaBai database is shared and may outlive a test session, so assertions hold whether rows are
/// new or left by an earlier session.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel(nameof(ImportIntegrationTests))]
public sealed class DatabaseSourceImportTests(AppFixture fixture)
{
    private const string UpstreamDatabase = "sabai_import_upstream_fixture";
    private const string FilesBucket = "upstream-files";
    private static readonly SemaphoreSlim Setup = new(1, 1);
    private static string? _upstream;

    private static readonly string[] Entities =
    [
        "staff users", "village codes", "patients", "visits", "vitals", "puberty", "child vitals", "eyesight",
        "consults", "diagnoses", "dental", "referral partners", "referral runs", "referrals", "ingredients", "brands",
        "stock", "broadcasts",
    ];

    [Test]
    public async Task Import_FromUpstreamDatabase_BackfillsDataAndMedia_ThenASecondRunChangesNothing()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        await using var images = await FakeMediaHost.StartAsync();
        using var host = await BuildServicesAsync();
        var bucket = await UploadUpstreamFileAsync(host.Services);

        var first = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);

        // Only the dental record without a visit fails; the other judgment calls are skips.
        await Assert.That(first.Data.Failures.Select(x => (x.Entity, x.Key)).ToArray())
            .IsEquivalentTo(new[] { ("dental", "885003") });
        await Assert.That(first.Media.Failures.Count).IsEqualTo(0);
        await Assert.That(first.Data["dental"].Fetched).IsEqualTo(3);
        await Assert.That(first.Data["stock"].Fetched).IsEqualTo(4);
        await Assert.That(first.Data["referrals"].Fetched).IsEqualTo(3);
        await Assert.That(first.Data["referral runs"].Fetched).IsEqualTo(2);
        await Assert.That(first.Data["referral partners"].Fetched).IsEqualTo(1);
        await Assert.That(first.Data.Notes.Any(x => x.Contains("quantity 0"))).IsTrue();

        // Data that has no SaBai counterpart is counted in the notes, not dropped silently.
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream orders row(s) not imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream order_items row(s) not imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream stock_changes row(s) not imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream files with no patient row(s) not imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("users.team: 6 upstream user(s)"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("users.role: 3 upstream user(s)"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("users.year: 2 upstream user(s)"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("users.remarks: 1 upstream user(s)"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("1 upstream user(s) are not referenced by any imported record"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("1 dental row(s) have dental.image text"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.Contains("updated_at") && x.Contains("not carried over"))).IsTrue();
        // tRPC limitations are not noted here: this source reads everything.
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("tRPC source"))).IsFalse();
        await Assert.That(first.Media[MediaImporter.DentalPhotos].Fetched).IsEqualTo(2);
        await Assert.That(first.Media[MediaImporter.DentalAttachments].Fetched).IsEqualTo(2);
        await Assert.That(first.Media.Notes.Any(x => x.Contains("1 dental mouth photo(s) not linked: the file is deleted upstream"))).IsTrue();

        await using (var scope = host.Services.CreateAsyncScope())
        {
            await AssertImportedAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), scope.ServiceProvider);
        }

        var second = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);
        foreach (var entity in Entities)
        {
            var c = second.Data[entity];
            await Assert.That(c.Created + c.Updated).IsEqualTo(0);
        }

        await Assert.That(second.Media[MediaImporter.Photos].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.Faces].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.Files].Created + second.Media[MediaImporter.Files].Updated).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.DentalPhotos].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.DentalAttachments].Created).IsEqualTo(0);
        await Assert.That(second.Media.FailureCount).IsEqualTo(0);
        await Assert.That(second.Data.FailureCount).IsEqualTo(first.Data.FailureCount);
    }

    [Test]
    public async Task DryRun_ReadsAndMapsEverythingButWritesNothing()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        await using var images = await FakeMediaHost.StartAsync();
        using var host = await BuildServicesAsync();
        var bucket = await UploadUpstreamFileAsync(host.Services);
        var before = await CountRowsAsync(host);

        var result = await RunAsync(host, upstream, bucket, images.BaseUrl, ct, dryRun: true);

        await Assert.That(await CountRowsAsync(host)).IsEquivalentTo(before);
        // Mapped and checked like a real run, including the new stages.
        await Assert.That(result.Data["referrals"].Fetched).IsEqualTo(3);
        await Assert.That(result.Data["referrals"].Failed).IsEqualTo(0);
        await Assert.That(result.Data["referral runs"].Created + result.Data["referral runs"].Skipped).IsEqualTo(2);
        await Assert.That(result.Data.Failures.Select(x => (x.Entity, x.Key)).ToArray()).IsEquivalentTo(new[] { ("dental", "885003") });
        await Assert.That(result.Media[MediaImporter.DentalPhotos].Fetched).IsEqualTo(2);
        await Assert.That(result.Media[MediaImporter.DentalPhotos].Failed).IsEqualTo(0);
    }

    [Test]
    public async Task AnUpstreamDatabaseOlderThanMigration0042_IsRefusedInsteadOfImportedWithoutItsReferralData()
    {
        const string old = "sabai_import_upstream_old_fixture";
        var upstream = await UpstreamConnectionStringAsync();
        var server = new NpgsqlConnectionStringBuilder(upstream) { Database = "postgres" }.ConnectionString;
        await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {old} WITH (FORCE)");
        await ExecuteAsync(server, $"CREATE DATABASE {old}");
        var oldDatabase = new NpgsqlConnectionStringBuilder(server) { Database = old }.ConnectionString;
        try
        {
            await ExecuteAsync(oldDatabase, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", "upstream-database-schema.sql")));
            await ExecuteAsync(oldDatabase, "ALTER TABLE referrals DROP COLUMN referral_summary");
            using var source = new DatabaseUpstreamSource(oldDatabase);

            var ex = await Assert.ThrowsAsync<UpstreamDatabaseException>(() => source.FetchSnapshotAsync(_ => { }, CancellationToken.None));

            await Assert.That(ex!.Message).Contains("referrals.referral_summary");
            await Assert.That(ex.Message).Contains("older than upstream's migration 0042");
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {old} WITH (FORCE)");
        }
    }

    [Test]
    public async Task ReadOnlyTransaction_RefusesWrites()
    {
        using var source = new DatabaseUpstreamSource(await UpstreamConnectionStringAsync());

        var ex = await Assert.ThrowsAsync<ReadOnlyViolationException>(() => source.ReadOnlyAsync(async (conn, tx) =>
        {
            await using var insert = new NpgsqlCommand(
                "INSERT INTO village_codes (code, name, color_hex) VALUES ('NOPE', 'Nope', '#000000')", conn, tx);
            return await insert.ExecuteNonQueryAsync();
        }, CancellationToken.None));

        // Postgres itself refused it (25006, read_only_sql_transaction).
        await Assert.That(ex!.Message).Contains("read-only transaction");
        await using var admin = new NpgsqlConnection(await UpstreamConnectionStringAsync());
        await admin.OpenAsync();
        await using var count = new NpgsqlCommand("SELECT count(*) FROM village_codes WHERE code = 'NOPE'", admin);
        await Assert.That((long)(await count.ExecuteScalarAsync())!).IsEqualTo(0);
    }

    [Test]
    public async Task RowLevelSecurityOnConsults_StopsTheImportForALoginItWouldHideRowsFrom()
    {
        // Upstream enables RLS on consults with no policies: any login but the owner (or a
        // BYPASSRLS role) would silently read zero consults.
        var role = $"sabai_import_reader_{Guid.NewGuid():N}"[..40];
        var upstream = await UpstreamConnectionStringAsync();
        await ExecuteAsync(upstream,
            $"CREATE ROLE {role} LOGIN PASSWORD 'reader'; GRANT USAGE ON SCHEMA public TO {role}; "
            + $"GRANT SELECT ON ALL TABLES IN SCHEMA public TO {role};");
        try
        {
            var reader = new NpgsqlConnectionStringBuilder(upstream) { Username = role, Password = "reader" }.ConnectionString;
            using var source = new DatabaseUpstreamSource(reader);
            var ex = await Assert.ThrowsAsync<UpstreamDatabaseException>(() => source.FetchSnapshotAsync(_ => { }, CancellationToken.None));
            await Assert.That(ex!.Message).Contains("row-level security would hide rows of consults");
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(upstream, $"DROP OWNED BY {role}; DROP ROLE {role};");
        }
    }

    private static async Task AssertImportedAsync(AppDbContext db, IServiceProvider services)
    {
        // Staff placeholders are named from upstream's users table.
        var consult = await db.Consults.Include(x => x.Doctor).Include(x => x.Diagnoses).SingleAsync(x => x.Id == Ids.Consult(860002));
        await Assert.That(consult.Doctor.Nickname).IsEqualTo("Nurse Kosal");
        await Assert.That(consult.Doctor.PasswordHash).IsNull();
        await Assert.That(consult.Diagnoses.Single(x => x.Id == Ids.Diagnosis(870003)).Category).IsEqualTo(DiagnosisCategory.Others);
        await Assert.That((await db.Broadcasts.SingleAsync(x => x.Id == Ids.Broadcast(895001))).CreatedBy).IsEqualTo("Dr Bopha");

        var patient = await db.Patients.Include(x => x.VillageCode).SingleAsync(x => x.Id == Ids.Patient(810001));
        await Assert.That(patient.Number).IsEqualTo(810001);
        await Assert.That(patient.VillageCode!.Code).IsEqualTo("DBV1");
        await Assert.That((await db.Patients.SingleAsync(x => x.Id == Ids.Patient(810002))).IdentificationNumber).IsNull();
        await Assert.That((await db.VillageCodes.SingleAsync(x => x.Id == Ids.VillageCode(81002))).IsVisible).IsFalse();

        var vitals = await db.Vitals.Include(x => x.ChildVitals).Include(x => x.Puberty).SingleAsync(x => x.Id == Ids.Vitals(830001));
        await Assert.That(vitals.Height).IsEqualTo(110.25m);
        await Assert.That(vitals.ChildVitals!.OralCavity).IsEqualTo("caries");
        await Assert.That(vitals.ChildVitals.Pallor).IsEqualTo(false);
        await Assert.That(vitals.Puberty!.ThelarcheAge).IsEqualTo(9);

        // Dental (one per visit upstream): history, examination, treatment, referral and the photo.
        var dental = await db.DentalConsults.Include(x => x.Attachments).SingleAsync(x => x.VisitId == Ids.Visit(820001));
        await Assert.That(dental.Id).IsEqualTo(Ids.Dental(885001));
        await Assert.That(dental.Diagnoses).IsEquivalentTo(new[] { "Dental caries", "Gingivitis" });
        await Assert.That(dental.BrushingFrequency).IsEqualTo(BrushingFrequency.ThreeOrMore);
        await Assert.That(dental.Lymphadenopathy).IsEqualTo(Lymphadenopathy.NotAssessed);
        await Assert.That(dental.Caries).IsEqualTo(CariesStatus.NonCavitated);
        await Assert.That(dental.FacialSwelling).IsEqualTo(AbsentPresent.Present);
        await Assert.That(dental.Calculus).IsEqualTo(AbsentPresent.Absent);
        await Assert.That(dental.FluorideDone).IsEqualTo(true);
        await Assert.That(dental.FluorideToothNumbers).IsEqualTo("11, 21");
        await Assert.That(dental.FluorideOperator).IsEqualTo("Dr Bopha");
        await Assert.That(dental.SdfDone).IsEqualTo(false);
        await Assert.That(dental.ChiefComplaint).IsEqualTo("toothache");
        await Assert.That(dental.ReferredFor).IsEqualTo(DentalReferralType.Extraction);
        await Assert.That(dental.ReferralPriority).IsEqualTo(DentalReferralPriority.Urgent);
        await Assert.That(dental.ReferralNotes).IsEqualTo("upper left molar");
        await Assert.That(dental.RecommendedFacility).IsEqualTo("Database Dental Clinic");
        await Assert.That(dental.RecordedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T02:30:00Z"));
        // Mouth photo -> the copied file; attachment -> a DentalAttachment on the copied file.
        await Assert.That(dental.ImageFileId).IsEqualTo(Ids.File(899001));
        await Assert.That(dental.Attachments.Select(x => x.FileId)).IsEquivalentTo(new[] { Ids.File(899003) });
        await Assert.That(dental.Attachments.Single().Id).IsEqualTo(Ids.DentalAttachment(820001, 899003));
        var second = await db.DentalConsults.Include(x => x.Attachments).SingleAsync(x => x.Id == Ids.Dental(885002));
        await Assert.That(second.ReferredFor).IsEqualTo(DentalReferralType.NotReferred);
        await Assert.That(second.ReferralPriority).IsEqualTo(DentalReferralPriority.Routine);
        // Its "mouth photo" is a file deleted upstream: not linked. The attachment to it is (SaBai hides deleted files).
        await Assert.That(second.ImageFileId).IsNull();
        await Assert.That(second.Attachments.Select(x => x.FileId)).IsEquivalentTo(new[] { Ids.File(899002) });
        await Assert.That(await db.DentalConsults.AnyAsync(x => x.Id == Ids.Dental(885003))).IsFalse();

        // Referral partner, runs (past, one closed), referrals with booth, party and money, consult summary.
        var partner = await db.ReferralPartners.SingleAsync(x => x.Id == Ids.ReferralPartner(Guid.Parse("8b000000-0000-4000-8000-000000000001")));
        await Assert.That(partner.Name).IsEqualTo("Database Eye Hospital");
        await Assert.That(partner.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T00:00:00Z"));
        var morning = await db.ReferralRuns.SingleAsync(x => x.Id == Ids.ReferralRun(881001));
        await Assert.That(morning.Date).IsEqualTo(new DateOnly(2025, 7, 5));
        await Assert.That(morning.Time).IsEqualTo(new TimeOnly(9, 0));
        await Assert.That(morning.IsAcceptingNewReferrals).IsTrue();
        var afternoon = await db.ReferralRuns.SingleAsync(x => x.Id == Ids.ReferralRun(881002));
        await Assert.That(afternoon.Time).IsEqualTo(new TimeOnly(13, 30));
        await Assert.That(afternoon.IsAcceptingNewReferrals).IsFalse();

        var referral = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880001));
        await Assert.That(referral.ConsultId).IsEqualTo(Ids.Consult(860002));
        await Assert.That(referral.ReferralState).IsEqualTo(ReferralState.Seen);
        await Assert.That(referral.ReferralSummary).IsEqualTo("Blurry vision, eye clinic");
        await Assert.That(referral.ReferredToId).IsEqualTo(partner.Id);
        await Assert.That(referral.ReferralRunId).IsEqualTo(morning.Id);
        await Assert.That(referral.ReferralOutcome).IsEqualTo("seen by the ophthalmologist");
        await Assert.That(referral.ReferralPartyResults).IsEqualTo("seen by the ophthalmologist");
        await Assert.That(referral.GuardiansContacted).IsEqualTo(GuardiansContacted.No);
        await Assert.That(referral.ClassOfService).IsEqualTo(ReferralServiceClass.ImagingDiagnostics);
        await Assert.That(referral.DescriptionOfService).IsEqualTo("retinal scan");
        await Assert.That(referral.PatientSummaryFromScreening).IsEqualTo("diabetic, 60 years");
        await Assert.That(referral.RemarksAtBooth).IsEqualTo("came with grandson");
        await Assert.That(referral.PresentAtReferralParty).IsTrue();
        await Assert.That(referral.FollowUp).IsTrue();
        await Assert.That(referral.DoctorsUpdated).IsTrue();
        await Assert.That(referral.AmountPaidUsd).IsEqualTo(12.50m);
        await Assert.That(referral.AmountPaidRiels).IsEqualTo(50000);
        await Assert.That(referral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-02T05:00:00Z"));
        async Task<string> Nickname(Guid? id) => (await db.Users.SingleAsync(x => x.Id == id)).Nickname;
        await Assert.That(await Nickname(referral.MemberInChargeId)).IsEqualTo("Member Sophea");
        await Assert.That(await Nickname(referral.MemberOnRunId)).IsEqualTo("Member Dara");
        await Assert.That(await Nickname(referral.MemberWhoPaidId)).IsEqualTo("Member Vanna");
        await Assert.That(await db.Users.AnyAsync(x => x.UserName == "upstream-8a000000000040008000000000000006")).IsFalse();

        var bare = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880002));
        await Assert.That(bare.ReferralState).IsEqualTo(ReferralState.New);
        await Assert.That(bare.ReferralSummary).IsEqualTo("Second summary");
        await Assert.That(bare.ReferredToId).IsNull();
        await Assert.That(bare.ReferralRunId).IsNull();
        await Assert.That(bare.MemberInChargeId).IsNull();
        await Assert.That(bare.AmountPaidUsd).IsNull();
        var completed = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880003));
        await Assert.That(completed.ReferralState).IsEqualTo(ReferralState.Completed);
        await Assert.That(completed.GuardiansContacted).IsEqualTo(GuardiansContacted.NotApplicable);
        await Assert.That(completed.ReferralRunId).IsEqualTo(afternoon.Id);
        // The consult carries the summary of its first referral that has one; the other has none.
        await Assert.That((await db.Consults.SingleAsync(x => x.Id == Ids.Consult(860002))).ReferralSummary).IsEqualTo("Blurry vision, eye clinic");
        await Assert.That((await db.Consults.SingleAsync(x => x.Id == Ids.Consult(860001))).ReferralSummary).IsNull();

        // Stock: reserved becomes active; dispensed and the empty split parent are left out.
        var stock = await db.MedicationStocks.Where(x => x.MedicationBrandId == Ids.Brand(890101)).ToListAsync();
        await Assert.That(stock.Select(x => x.Id).Order().ToArray())
            .IsEquivalentTo(new[] { Ids.Stock(890201), Ids.Stock(890202) }.Order().ToArray());
        await Assert.That(stock.Single(x => x.Id == Ids.Stock(890202)).Remarks).Contains(UpstreamMapper.ReservedRemark);
        // timestamp without time zone columns are taken as UTC.
        await Assert.That(stock[0].Expiry).IsEqualTo(DateTimeOffset.Parse("2027-01-01T00:00:00Z"));

        // Media: photo from <prefix>/<public id>, face with the recorded consent, the file from S3.
        await Assert.That(patient.PhotoStoredFileName).IsEqualTo($"patients/{patient.Id}/{Ids.PatientPhoto(810001):N}.png");
        await Assert.That(patient.LatestFaceId).IsNotNull();
        var faces = await services.GetRequiredService<FaceStore>().ListAsync($"patient:{patient.Id}", CancellationToken.None);
        await Assert.That(faces.Select(x => x.FaceId.ToString())).Contains(patient.LatestFaceId!);
        var file = await db.Files.SingleAsync(x => x.Id == Ids.File(899001));
        await Assert.That(file.FileName).IsEqualTo("referral.pdf");
        await Assert.That(file.SizeBytes).IsEqualTo(SampleFiles.Pdf.Length);
        // Deleted upstream: imported, flagged deleted (SaBai hides it like upstream did). Orphan (no patient): not imported.
        var deleted = await db.Files.SingleAsync(x => x.Id == Ids.File(899002));
        await Assert.That(deleted.IsDeleted).IsTrue();
        await Assert.That(deleted.PatientId).IsEqualTo(Ids.Patient(810002));
        await Assert.That(await db.Files.AnyAsync(x => x.Id == Ids.File(899004))).IsFalse();
        await Assert.That((await db.Files.SingleAsync(x => x.Id == Ids.File(899003))).Description).IsEqualTo("X-ray");
    }

    private sealed record Result(ImportReport Data, ImportReport Media);

    private static async Task<Result> RunAsync(IHost host, string upstream, UpstreamFilesBucket bucket, Uri images, CancellationToken ct, bool dryRun = false)
    {
        using var source = new DatabaseUpstreamSource(upstream, bucket);
        using var downloader = new MediaDownloader(null, maxAttempts: 1);
        var data = new ImportReport();
        await new DataImporter(host.Services, data, dryRun, _ => { }).RunAsync(await source.FetchSnapshotAsync(_ => { }, ct), ct);
        var media = new ImportReport();
        await new MediaImporter(
            host.Services,
            source,
            downloader,
            new FixedEmbedder(),
            media,
            new MediaOptions(dryRun, 2, AssumedFaceConsent.UpstreamEnrolled, IncludeFiles: true, CloudinaryUrlPrefix: $"{images.ToString().TrimEnd('/')}/demo"),
            _ => { }
        ).RunAsync(ct);
        return new Result(data, media);
    }

    /// <summary>Creates the upstream database once per session, from the schema and seed fixtures.</summary>
    private async Task<string> UpstreamConnectionStringAsync()
    {
        await Setup.WaitAsync();
        try
        {
            if (_upstream is not null)
            {
                return _upstream;
            }

            var server = new NpgsqlConnectionStringBuilder(await fixture.App.GetConnectionStringAsync("sabai")) { Database = "postgres" };
            await ExecuteAsync(server.ConnectionString, $"DROP DATABASE IF EXISTS {UpstreamDatabase} WITH (FORCE)");
            await ExecuteAsync(server.ConnectionString, $"CREATE DATABASE {UpstreamDatabase}");
            var upstream = new NpgsqlConnectionStringBuilder(server.ConnectionString) { Database = UpstreamDatabase }.ConnectionString;
            foreach (var fixtureFile in new[] { "upstream-database-schema.sql", "upstream-database-seed.sql" })
            {
                await ExecuteAsync(upstream, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", fixtureFile)));
            }

            return _upstream = upstream;
        }
        finally
        {
            Setup.Release();
        }
    }

    /// <summary>Puts the seed's files (live and soft-deleted) where upstream keeps them: its s3_key in the files bucket.</summary>
    private async Task<UpstreamFilesBucket> UploadUpstreamFileAsync(IServiceProvider services)
    {
        var fs = fixture.App.GetEndpoint("fs", "s3");
        var bucket = new UpstreamFilesBucket(fs.ToString().TrimEnd('/'), "rustfsadmin", "rustfsadmin", FilesBucket, "us-east-1");
        var s3 = services.GetRequiredService<IAmazonS3>();
        await RustFsS3.EnsureBucketAsync(s3, new RustFsSettings { Bucket = FilesBucket }, CancellationToken.None);
        await s3.PutObjectAsync(new PutObjectRequest
        {
            BucketName = FilesBucket,
            Key = "patients/810001/referral.pdf",
            InputStream = new MemoryStream(SampleFiles.Pdf),
            ContentType = "application/pdf",
        });
        foreach (var key in new[] { "patients/810001/xray.pdf", "patients/810002/old.pdf" })
        {
            await s3.PutObjectAsync(new PutObjectRequest
            {
                BucketName = FilesBucket,
                Key = key,
                InputStream = new MemoryStream(SampleFiles.Pdf),
                ContentType = "application/pdf",
            });
        }

        return bucket;
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync();
        await using var command = new NpgsqlCommand(sql, conn);
        await command.ExecuteNonQueryAsync();
    }

    /// <summary>
    /// Imported rows get deterministic ids stamped from 2020 (see <c>DeterministicIds</c>), so they sort
    /// before every row the API creates. Counting only those keeps the check about the import: other
    /// tests share this database and add their own rows while it runs.
    /// </summary>
    private static readonly Guid ImportedIdsEnd = ImportedIdsBelow(new DateTimeOffset(2021, 1, 1, 0, 0, 0, TimeSpan.Zero));

    private static Guid ImportedIdsBelow(DateTimeOffset time)
    {
        var ms = time.ToUnixTimeMilliseconds();
        Span<byte> bytes = stackalloc byte[16];
        for (var i = 0; i < 6; i++)
        {
            bytes[i] = (byte)(ms >> (8 * (5 - i)));
        }

        return new Guid(bytes, bigEndian: true);
    }

    /// <summary>Row counts of imported rows, which a dry run must leave as they were.</summary>
    private static async Task<Dictionary<string, int>> CountRowsAsync(IHost host)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var end = ImportedIdsEnd;
        var auditEntityIds = await db.AuditLogs.Where(x => x.EntityId != null).Select(x => x.EntityId!).ToListAsync();
        return new Dictionary<string, int>
        {
            ["referrals"] = await db.Referrals.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["runs"] = await db.ReferralRuns.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["partners"] = await db.ReferralPartners.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["dental"] = await db.DentalConsults.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["dental with photo"] = await db.DentalConsults.CountAsync(x => x.Id.CompareTo(end) < 0 && x.ImageFileId != null),
            ["attachments"] = await db.DentalAttachments.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["files"] = await db.Files.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["staff"] = await db.Users.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["consults with summary"] = await db.Consults.CountAsync(x => x.Id.CompareTo(end) < 0 && x.ReferralSummary != null),
            ["audit of imported rows"] = auditEntityIds.Count(x => Guid.TryParse(x, out var id) && id.CompareTo(end) < 0),
        };
    }

    private async Task<IHost> BuildServicesAsync()
    {
        var fs = fixture.App.GetEndpoint("fs", "s3");
        return ImportServices.Build(
            [],
            new Dictionary<string, string?>
            {
                ["ConnectionStrings:sabai"] = await fixture.App.GetConnectionStringAsync("sabai"),
                ["ConnectionStrings:qdrant"] = await fixture.App.GetConnectionStringAsync("qdrant"),
                ["ConnectionStrings:fs-sabai"] = $"Endpoint={fs};AccessKey=rustfsadmin;SecretKey=rustfsadmin;Bucket=sabai",
            }
        );
    }

    /// <summary>A fixed 512-d embedding: the bundled face model finds no face in generated images.</summary>
    private sealed class FixedEmbedder : IFaceEmbedder
    {
        public Task<float[]?> EmbedLargestFaceAsync(RgbImage image, CancellationToken ct)
        {
            var embedding = new float[512];
            for (var i = 0; i < embedding.Length; i++)
            {
                embedding[i] = (float)Math.Cos(i + image.Height);
            }

            return Task.FromResult<float[]?>(embedding);
        }
    }
}

/// <summary>Choosing the upstream source on the command line.</summary>
public sealed class ImportSourceOptionsTests
{
    [Test]
    public async Task UpstreamDb_SelectsTheDatabaseSource_WithAnOptionalFilesBucket()
    {
        var options = ImportOptions.Parse([
            "data", "--upstream-db", "Host=db.example.org;Database=postgres;Username=postgres;Password=x",
            "--upstream-files-s3", "Endpoint=https://s3.example.org;AccessKey=a;SecretKey=b;Bucket=files",
        ]);

        await Assert.That(options.UpstreamUrl).IsNull();
        await Assert.That(options.UpstreamDatabase).Contains("db.example.org");
        await Assert.That(options.UpstreamFilesS3!.Bucket).IsEqualTo("files");
        await Assert.That(options.UpstreamFilesS3.Region).IsEqualTo("us-east-1");
        // Keys never end up in output.
        await Assert.That(options.UpstreamFilesS3.ToString()).DoesNotContain("SecretKey");
    }

    [Test]
    public async Task BothSources_OrNeither_OrABadValue_AreRefused()
    {
        Assert.Throws<ArgumentException>(() => ImportOptions.Parse(["data", "--upstream-db", "Host=x", "--upstream-url", "https://x.org"]));
        Assert.Throws<ArgumentException>(() => ImportOptions.Parse(["data", "--upstream-url", "https://x.org", "--upstream-files-s3", "Endpoint=a;AccessKey=b;SecretKey=c;Bucket=d"]));
        Assert.Throws<ArgumentException>(() => ImportOptions.Parse(["data", "--upstream-db", "Host=x", "--upstream-files-s3", "Endpoint=a"]));
        Assert.Throws<ArgumentException>(() => ImportOptions.Parse(["data", "--upstream-db", "NotAKey=1"]));
        await Assert.That(ImportOptions.Parse(["data", "--upstream-url", "https://x.org"]).UpstreamDatabase).IsNull();
    }
}
