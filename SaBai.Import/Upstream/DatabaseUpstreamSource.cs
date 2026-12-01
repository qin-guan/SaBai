using System.Data;
using System.Data.Common;
using Amazon.S3;
using Amazon.S3.Model;
using Npgsql;
using SaBai.API.Storage;

namespace SaBai.Import.Upstream;

/// <summary>
/// Reads upstream (project-sabai) straight from its Postgres database, e.g. a Supabase project or
/// a restore of its <c>pg_dump</c>. Tables and columns are those of upstream's Drizzle schema
/// (<c>public.patients</c>, <c>public.visits</c>, ...); see README, "Database source".
/// </summary>
/// <remarks>
/// Read-only by construction: every query runs inside a transaction opened with
/// <c>SET TRANSACTION READ ONLY</c> (checked with <c>SHOW transaction_read_only</c> before
/// anything is read), so Postgres itself refuses any write. All SQL is the constants in
/// <see cref="Sql"/>: SELECTs only, no string interpolation. Files are read with S3
/// <c>GetObject</c> only, and only when a files bucket is configured.
/// </remarks>
public sealed class DatabaseUpstreamSource : IUpstreamSource, IDisposable
{
    private readonly string _connectionString;
    private readonly string _description;
    private readonly UpstreamFilesBucket? _files;
    private readonly IAmazonS3? _s3;
    private readonly SemaphoreSlim _filesGate = new(1, 1);
    private Dictionary<int, List<UpFile>>? _filesByPatient;
    private int _queries;

    public DatabaseUpstreamSource(string connectionString, UpstreamFilesBucket? files = null, IAmazonS3? s3 = null)
    {
        NpgsqlConnectionStringBuilder builder;
        try
        {
            builder = new NpgsqlConnectionStringBuilder(connectionString);
        }
        catch (ArgumentException ex)
        {
            throw new ArgumentException($"The upstream database connection string is not valid: {ex.Message}");
        }

        if (string.IsNullOrWhiteSpace(builder.ApplicationName))
        {
            builder.ApplicationName = "sabai-import";
        }

        _connectionString = builder.ConnectionString;
        _description = $"Postgres {builder.Host}:{builder.Port}/{builder.Database} as {builder.Username} (read-only transaction)";
        _files = files;
        _s3 = files is null ? null : s3 ?? RustFsS3.CreateClient(files.ToSettings());
    }

    public string Description => _description;

    public bool CanReadFiles => _files is not null;

    public string? Summary => $"Upstream database queries run: {_queries} (all SELECTs in read-only transactions).";

    /// <summary>
    /// The SQL this source runs. Table names are unqualified, so a <c>Search Path</c> in the
    /// connection string can point at a schema other than <c>public</c>. Dates are read as
    /// <c>timestamptz</c> with the session time zone set to UTC, so <c>timestamp without time
    /// zone</c> columns are taken as UTC, as upstream's Drizzle client does.
    /// </summary>
    internal static class Sql
    {
        public const string VillageCodes =
            "SELECT id, code, name, color_hex, is_visible, created_at::timestamptz, updated_at::timestamptz FROM village_codes ORDER BY id";

        public const string Patients =
            """
            SELECT id, name, identification_number, contact_no, gender::text, date_of_birth::timestamptz,
                   has_poor_card, has_bs2_card, drug_allergy, has_sabai_card, patient_image_public_id, rekognition_face_id
            FROM patients ORDER BY id
            """;

        public const string Visits = "SELECT id, date::timestamptz, patient_id, village_code_id FROM visits ORDER BY id";

        public const string Vitals =
            """
            SELECT id, height::text, weight::text, temperature::text, systolic, diastolic, heart_rate,
                   hemocue_count::text, diabetes_mellitus, urine_test, blood_glucose_non_fasting::text,
                   blood_glucose_fasting::text, hba1c::text, others, visit_id
            FROM vitals ORDER BY id
            """;

        public const string ChildVitals =
            """
            SELECT id, gross_motor, red_reflex, scoliosis, pallor, oral_cavity, heart, abdomen, lungs, hernial_orifices, vital_id
            FROM child_vitals ORDER BY id
            """;

        public const string Puberty =
            """
            SELECT id, pubarche, pubarche_age, thelarche, thelarche_age, menarche, menarche_age, voice_change,
                   voice_change_age, testicular_growth, testicular_growth_age, additional_notes, vital_id
            FROM puberty ORDER BY id
            """;

        public const string Eyesight =
            """
            SELECT id, visit_id, left_eye_degree, right_eye_degree, left_eye_pinhole, right_eye_pinhole,
                   left_astigmatism, right_astigmatism, comments, left_prescribed_glasses_degree, right_prescribed_glasses_degree
            FROM eyesight ORDER BY id
            """;

        public const string Consults =
            """
            SELECT id, date::timestamptz, past_medical_history, consultation, treatment_plan, remarks, doctor_id, visit_id
            FROM consults ORDER BY id
            """;

        public const string Diagnoses = "SELECT id, details, category, consult_id FROM diagnosis ORDER BY id";

        public const string Dental =
            """
            SELECT id, visit_id, previous_dental_visit::text, extraction, previous_dental_treatment::text, toothache,
                   dental_trauma, current_toothache, tooth_sensitivity, bleeding_gums, brushing_frequency::text,
                   fluoride_toothpaste::text, sugar_consumption::text, other_dental_history, chief_complaint,
                   facial_symmetry::text, facial_swelling, lymphadenopathy::text, mouth_opening::text, oral_hygiene::text,
                   plaque::text, calculus, gingival_condition::text, caries::text, missing_teeth, fractured_teeth,
                   mucosal_lesions, malocclusion::text, fluoride_status::text, fluoride_operator, fluoride_tooth_number,
                   sealant_status::text, sealant_operator, sealant_tooth_number, sdf_status::text, sdf_operator,
                   sdf_tooth_number, scaling_status::text, scaling_operator, scaling_tooth_number, remarks, image,
                   created_at::timestamptz
            FROM dental ORDER BY id
            """;

        public const string DentalDiagnoses = "SELECT dental_id, description FROM dental_diagnosis ORDER BY id";

        public const string Referrals =
            """
            SELECT id, referred_for, referral_notes, referral_state::text, referral_outcome, consult_id, created_at::timestamptz
            FROM referrals ORDER BY id
            """;

        /// <summary>Only in later upstream versions; read when the table exists.</summary>
        public const string ReferralPartners =
            "SELECT id, name, remarks, is_active, created_at::timestamptz, updated_at::timestamptz FROM referral_partners ORDER BY id";

        public const string Ingredients =
            "SELECT id, name, unit_of_measurement, fall_below, remarks FROM medication_active_ingredients ORDER BY id";

        public const string Brands = "SELECT id, name, active_ingredient_id, remarks FROM medication_brands ORDER BY id";

        /// <summary>All rows, including quantity 0 (the tRPC list leaves those out).</summary>
        public const string Stock =
            """
            SELECT id, medication_brand_id, quantity, expiry::timestamptz, location, stock_status::text, remarks
            FROM medication_stock ORDER BY id
            """;

        public const string Broadcasts =
            """
            SELECT b.id, b.title, b.body, b.severity::text, b.created_by, b.created_at::timestamptz,
                   b.published_at::timestamptz, b.attempts, u.name
            FROM broadcasts b LEFT JOIN users u ON u.id = b.created_by
            ORDER BY b.id
            """;

        /// <summary>Only id and name: what the placeholder staff accounts are named after.</summary>
        public const string Users = "SELECT id, name FROM users ORDER BY id";

        public const string Files =
            """
            SELECT id, patient_id, s3_key, content_type, file_name, description, is_deleted, created_at::timestamptz
            FROM files WHERE NOT is_deleted AND patient_id IS NOT NULL ORDER BY id
            """;

        /// <summary>Which of the given tables exist (resolved through the search path).</summary>
        public const string ExistingTables =
            "SELECT t FROM unnest(@tables::text[]) AS t WHERE to_regclass(t) IS NOT NULL";

        /// <summary>
        /// Tables whose rows row-level security would hide from this login: RLS enabled, and the
        /// login neither bypasses RLS nor owns the table (owners bypass it unless it is forced).
        /// Upstream enables RLS on <c>consults</c> without policies, so other roles see no rows.
        /// </summary>
        public const string HiddenByRowSecurity =
            """
            SELECT c.relname::text
            FROM unnest(@tables::text[]) AS t
            JOIN pg_class c ON c.oid = to_regclass(t)
            WHERE c.relrowsecurity
              AND NOT (SELECT r.rolsuper OR r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user)
              AND (c.relforcerowsecurity OR NOT pg_has_role(current_user, c.relowner, 'USAGE'))
            """;
    }

    /// <summary>Tables the data phase needs (from upstream's schema).</summary>
    internal static readonly string[] RequiredTables =
    [
        "village_codes", "patients", "visits", "vitals", "child_vitals", "puberty", "eyesight", "consults", "diagnosis",
        "dental", "dental_diagnosis", "referrals", "medication_active_ingredients", "medication_brands",
        "medication_stock", "broadcasts", "users", "files",
    ];

    public Task<UpstreamSnapshot> FetchSnapshotAsync(Action<string> log, CancellationToken ct) =>
        ReadOnlyAsync(async (conn, tx) =>
        {
            log("Reading upstream database (read-only transaction)...");
            await CheckTablesAsync(conn, tx, ct);

            async Task<List<T>> List<T>(string name, string sql, Func<DbDataReader, T> map)
            {
                var rows = await QueryAsync(conn, tx, sql, map, ct);
                log($"  {name}: {rows.Count}");
                return rows;
            }

            var villages = await List("village_codes", Sql.VillageCodes, r => new UpVillageCode(
                r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetBoolean(4), Time(r, 5), Time(r, 6)));
            var patients = await List("patients", Sql.Patients, ReadPatient);
            var visits = await List("visits", Sql.Visits, r => new UpVisit(r.GetInt32(0), Time(r, 1), r.GetInt32(2), r.GetInt32(3)));
            var vitals = await List("vitals", Sql.Vitals, r => new UpVitals(
                r.GetInt32(0), Str(r, 1), Str(r, 2), Str(r, 3), Int(r, 4), Int(r, 5), Int(r, 6), Str(r, 7), Bool(r, 8),
                Str(r, 9), Str(r, 10), Str(r, 11), Str(r, 12), Str(r, 13), r.GetInt32(14)));
            var childVitals = await List("child_vitals", Sql.ChildVitals, r => new UpChildVitals(
                r.GetInt32(0), Str(r, 1), Str(r, 2), Str(r, 3), Bool(r, 4), Str(r, 5), Str(r, 6), Str(r, 7), Str(r, 8),
                Str(r, 9), r.GetInt32(10)));
            var puberty = await List("puberty", Sql.Puberty, r => new UpPuberty(
                r.GetInt32(0), Bool(r, 1), Int(r, 2), Bool(r, 3), Int(r, 4), Bool(r, 5), Int(r, 6), Bool(r, 7), Int(r, 8),
                Bool(r, 9), Int(r, 10), Str(r, 11), r.GetInt32(12)));
            var eyesight = await List("eyesight", Sql.Eyesight, r => new UpEyesight(
                r.GetInt32(0), r.GetInt32(1), Str(r, 2), Str(r, 3), Str(r, 4), Str(r, 5), Str(r, 6), Str(r, 7), Str(r, 8),
                Str(r, 9), Str(r, 10)));
            var diagnoses = (await List("diagnosis", Sql.Diagnoses, r => new UpDiagnosis(
                r.GetInt32(0), r.GetString(1), Str(r, 2), r.GetInt32(3))))
                .GroupBy(x => x.ConsultId)
                .ToDictionary(g => g.Key, g => (IReadOnlyList<UpDiagnosis>)[.. g]);
            var consults = await List("consults", Sql.Consults, r => new UpConsult(
                r.GetInt32(0), Time(r, 1), Str(r, 2), Str(r, 3), Str(r, 4), Str(r, 5), r.GetGuid(6), r.GetInt32(7),
                diagnoses.GetValueOrDefault(r.GetInt32(0)) ?? []));
            var dentalDiagnoses = (await List("dental_diagnosis", Sql.DentalDiagnoses, r => (DentalId: r.GetInt32(0), Text: r.GetString(1))))
                .GroupBy(x => x.DentalId)
                .ToDictionary(g => g.Key, g => (IReadOnlyList<string>)[.. g.Select(x => x.Text)]);
            var dental = await List("dental", Sql.Dental, r => ReadDental(r, dentalDiagnoses));
            var referrals = await List("referrals", Sql.Referrals, r => new UpReferral(
                r.GetInt32(0), r.GetString(1), Str(r, 2), r.GetString(3), Str(r, 4), r.GetInt32(5), Time(r, 6)));
            var partners = await TableExistsAsync(conn, tx, "referral_partners", ct)
                ? await List("referral_partners", Sql.ReferralPartners, r => new UpReferralPartner(
                    r.GetGuid(0), r.GetString(1), Str(r, 2), r.GetBoolean(3), Time(r, 4), Time(r, 5)))
                : [];
            var ingredients = await List("medication_active_ingredients", Sql.Ingredients, r => new UpIngredient(
                r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetInt32(3), Str(r, 4)));
            var brands = await List("medication_brands", Sql.Brands, r => new UpBrand(
                r.GetInt32(0), r.GetString(1), r.GetInt32(2), Str(r, 3)));
            var stock = await List("medication_stock", Sql.Stock, r => new UpStock(
                r.GetInt32(0), r.GetInt32(1), r.GetInt32(2), Time(r, 3), r.GetString(4), r.GetString(5), Str(r, 6)));
            var broadcasts = await List("broadcasts", Sql.Broadcasts, r => new UpBroadcast(
                r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), r.IsDBNull(4) ? null : r.GetGuid(4),
                Time(r, 5), r.IsDBNull(6) ? null : Time(r, 6), r.GetInt32(7), Str(r, 8)));
            var users = await List("users", Sql.Users, r => new UpUser(r.GetGuid(0), r.GetString(1)));

            return new UpstreamSnapshot
            {
                VillageCodes = villages,
                Patients = patients,
                Visits = visits,
                Vitals = vitals,
                Puberty = puberty,
                Eyesight = eyesight,
                Consults = consults,
                Referrals = referrals,
                ReferralPartners = partners,
                Ingredients = ingredients,
                Brands = brands,
                Stock = stock,
                Broadcasts = broadcasts,
                Users = users,
                ChildVitals = childVitals,
                Dental = dental,
            };
        }, ct);

    public Task<IReadOnlyList<UpPatient>> ListPatientsAsync(CancellationToken ct) =>
        ReadOnlyAsync<IReadOnlyList<UpPatient>>(async (conn, tx) => await QueryAsync(conn, tx, Sql.Patients, ReadPatient, ct), ct);

    public async Task<IReadOnlyList<UpFile>> ListFilesAsync(int patientId, CancellationToken ct)
    {
        // One query for every patient's files, on first use.
        await _filesGate.WaitAsync(ct);
        try
        {
            _filesByPatient ??= await ReadOnlyAsync(async (conn, tx) =>
                (await QueryAsync(conn, tx, Sql.Files, r => new UpFile(
                    r.GetInt32(0), r.GetInt32(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                    r.GetBoolean(6), Time(r, 7), FileUrl: "")
                    , ct))
                .GroupBy(x => x.PatientId!.Value)
                .ToDictionary(g => g.Key, g => g.ToList()), ct);
        }
        finally
        {
            _filesGate.Release();
        }

        return _filesByPatient.GetValueOrDefault(patientId) ?? [];
    }

    /// <summary>S3 <c>GetObject</c> of the file's <c>s3_key</c> in the configured upstream bucket.</summary>
    public async Task<byte[]> ReadFileAsync(UpFile file, long maxBytes, CancellationToken ct)
    {
        if (_files is null || _s3 is null)
        {
            throw new MediaDownloadException("no upstream files bucket is configured (--upstream-files-s3)");
        }

        if (string.IsNullOrWhiteSpace(file.S3Key))
        {
            throw new MediaDownloadException("the file has no S3 key");
        }

        GetObjectResponse response;
        try
        {
            response = await _s3.GetObjectAsync(_files.Bucket, file.S3Key, ct);
        }
        catch (AmazonS3Exception ex)
        {
            throw new MediaDownloadException($"S3 GetObject of the file failed: {ex.StatusCode} {ex.ErrorCode}");
        }

        using (response)
        {
            if (response.ContentLength > maxBytes)
            {
                throw new MediaDownloadException($"File is larger than {maxBytes} bytes.");
            }

            await using var body = response.ResponseStream;
            using var buffer = new MemoryStream();
            var chunk = new byte[81920];
            int read;
            while ((read = await body.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > maxBytes)
                {
                    throw new MediaDownloadException($"File is larger than {maxBytes} bytes.");
                }

                buffer.Write(chunk, 0, read);
            }

            return buffer.ToArray();
        }
    }

    /// <summary>
    /// Runs <paramref name="work"/> in a REPEATABLE READ, READ ONLY transaction (one consistent
    /// snapshot), with the session time zone set to UTC. It is rolled back at the end.
    /// </summary>
    internal async Task<T> ReadOnlyAsync<T>(Func<NpgsqlConnection, NpgsqlTransaction, Task<T>> work, CancellationToken ct)
    {
        await using var conn = new NpgsqlConnection(_connectionString);
        try
        {
            await conn.OpenAsync(ct);
        }
        catch (Exception ex) when (ex is NpgsqlException or TimeoutException)
        {
            throw new UpstreamDatabaseException($"cannot connect to the upstream database: {ex.Message}");
        }

        await using var tx = await conn.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        await ExecuteAsync(conn, tx, "SET TRANSACTION READ ONLY", ct);
        await ExecuteAsync(conn, tx, "SET LOCAL TimeZone = 'UTC'", ct);
        await using (var check = new NpgsqlCommand("SHOW transaction_read_only", conn, tx))
        {
            Interlocked.Increment(ref _queries);
            if (await check.ExecuteScalarAsync(ct) is not "on")
            {
                throw new ReadOnlyViolationException("The upstream database transaction is not read-only; refusing to read.");
            }
        }

        try
        {
            return await work(conn, tx);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ReadOnlySqlTransaction)
        {
            throw new ReadOnlyViolationException($"Postgres refused a write in the read-only transaction: {ex.MessageText}");
        }
        catch (PostgresException ex)
        {
            throw new UpstreamDatabaseException($"{ex.MessageText} ({ex.SqlState}). Is this a project-sabai database? See README, \"Database source\".");
        }
        finally
        {
            await tx.RollbackAsync(CancellationToken.None);
        }
    }

    private async Task CheckTablesAsync(NpgsqlConnection conn, NpgsqlTransaction tx, CancellationToken ct)
    {
        var existing = await QueryAsync(conn, tx, Sql.ExistingTables, r => r.GetString(0), ct, RequiredTables);
        var missing = RequiredTables.Except(existing).ToList();
        if (missing.Count > 0)
        {
            throw new UpstreamDatabaseException(
                $"the upstream database has no table(s) {string.Join(", ", missing)} on its search path. "
                    + "Point the connection string at a project-sabai database (add 'Search Path=<schema>' if the tables are not in public)."
            );
        }

        var hidden = await QueryAsync(conn, tx, Sql.HiddenByRowSecurity, r => r.GetString(0), ct, RequiredTables);
        if (hidden.Count > 0)
        {
            throw new UpstreamDatabaseException(
                $"row-level security would hide rows of {string.Join(", ", hidden)} from this login. Connect as the tables' "
                    + "owner (on Supabase: the postgres role) or as a role with BYPASSRLS."
            );
        }
    }

    private async Task<bool> TableExistsAsync(NpgsqlConnection conn, NpgsqlTransaction tx, string table, CancellationToken ct) =>
        (await QueryAsync(conn, tx, Sql.ExistingTables, r => r.GetString(0), ct, [table])).Count > 0;

    private async Task<List<T>> QueryAsync<T>(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        string sql,
        Func<DbDataReader, T> map,
        CancellationToken ct,
        string[]? tables = null
    )
    {
        await using var command = new NpgsqlCommand(sql, conn, tx);
        if (tables is not null)
        {
            command.Parameters.AddWithValue("tables", tables);
        }

        Interlocked.Increment(ref _queries);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var rows = new List<T>();
        while (await reader.ReadAsync(ct))
        {
            rows.Add(map(reader));
        }

        return rows;
    }

    private async Task ExecuteAsync(NpgsqlConnection conn, NpgsqlTransaction tx, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, conn, tx);
        Interlocked.Increment(ref _queries);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static UpPatient ReadPatient(DbDataReader r) =>
        new(
            r.GetInt32(0),
            r.GetString(1),
            Str(r, 2),
            Str(r, 3),
            r.GetString(4),
            Time(r, 5),
            r.GetBoolean(6),
            r.GetBoolean(7),
            r.GetString(8),
            r.GetBoolean(9),
            Str(r, 10),
            Str(r, 11),
            // Upstream builds the photo URL from CLOUDINARY_URL_PREFIX, which is not in the
            // database: the media phase needs --cloudinary-url-prefix.
            PatientImageUrl: null
        );

    private static UpDental ReadDental(DbDataReader r, IReadOnlyDictionary<int, IReadOnlyList<string>> diagnoses) =>
        new(
            r.GetInt32(0), Int(r, 1), Str(r, 2), Bool(r, 3), Str(r, 4), Bool(r, 5), Bool(r, 6), Bool(r, 7), Bool(r, 8),
            Bool(r, 9), Str(r, 10), Str(r, 11), Str(r, 12), Str(r, 13), Str(r, 14), Str(r, 15), Bool(r, 16), Str(r, 17),
            Str(r, 18), Str(r, 19), Str(r, 20), Bool(r, 21), Str(r, 22), Str(r, 23), Bool(r, 24), Bool(r, 25), Bool(r, 26),
            Str(r, 27), Str(r, 28), Str(r, 29), Str(r, 30), Str(r, 31), Str(r, 32), Str(r, 33), Str(r, 34), Str(r, 35),
            Str(r, 36), Str(r, 37), Str(r, 38), Str(r, 39), Str(r, 40), Str(r, 41), r.IsDBNull(42) ? null : Time(r, 42),
            diagnoses.GetValueOrDefault(r.GetInt32(0)) ?? []
        );

    private static string? Str(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetString(i);

    private static int? Int(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetInt32(i);

    private static bool? Bool(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetBoolean(i);

    private static DateTimeOffset Time(DbDataReader r, int i) => r.GetFieldValue<DateTimeOffset>(i);

    public void Dispose()
    {
        _s3?.Dispose();
        _filesGate.Dispose();
    }
}

/// <summary>
/// Upstream's S3 bucket for patient files (the database only has each file's <c>s3_key</c>), as
/// <c>Endpoint=https://s3.ap-southeast-1.amazonaws.com;AccessKey=...;SecretKey=...;Bucket=...;Region=ap-southeast-1</c>.
/// Use keys that can only read the bucket.
/// </summary>
public sealed record UpstreamFilesBucket(string Endpoint, string AccessKey, string SecretKey, string Bucket, string Region)
{
    public static UpstreamFilesBucket Parse(string connectionString)
    {
        var parsed = new DbConnectionStringBuilder();
        try
        {
            parsed.ConnectionString = connectionString;
        }
        catch (ArgumentException)
        {
            throw new ArgumentException("--upstream-files-s3 must look like Endpoint=...;AccessKey=...;SecretKey=...;Bucket=...[;Region=...].");
        }

        string? Value(string key) => parsed.TryGetValue(key, out var v) && !string.IsNullOrWhiteSpace(v?.ToString()) ? v.ToString() : null;
        var endpoint = Value("Endpoint");
        var accessKey = Value("AccessKey");
        var secretKey = Value("SecretKey");
        var bucket = Value("Bucket");
        if (endpoint is null || accessKey is null || secretKey is null || bucket is null)
        {
            throw new ArgumentException("--upstream-files-s3 needs Endpoint, AccessKey, SecretKey and Bucket.");
        }

        return new UpstreamFilesBucket(endpoint, accessKey, secretKey, bucket, Value("Region") ?? "us-east-1");
    }

    internal RustFsSettings ToSettings() =>
        new() { Endpoint = Endpoint, AccessKey = AccessKey, SecretKey = SecretKey, Bucket = Bucket, Region = Region };

    // Never print the keys.
    public override string ToString() => $"s3 {Endpoint}/{Bucket}";
}

public sealed class UpstreamDatabaseException(string message) : Exception(message);
