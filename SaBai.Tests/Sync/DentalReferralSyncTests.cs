using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Sync;
using SaBai.Tests.Support;

namespace SaBai.Tests.Sync;

/// <summary>
/// The write-back of dental referrals. Upstream keeps a dental referral as four columns of its <c>dental</c> row,
/// so the writer maps the oldest Dental-kind referral of a dental consult onto them and a Dental-kind referral
/// never gets a row of its own in <c>referrals</c>. These tests run the real writer (<see cref="UpstreamSession"/>) against a
/// database built from upstream's schema, and the real outbox interceptor against the test database; every
/// assertion is about the rows each test made.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel(nameof(DentalReferralSyncTests))]
public sealed class DentalReferralSyncTests(AppFixture fixture)
{
    private const string UpstreamDatabase = "sabai_sync_writer_fixture";
    private static readonly SemaphoreSlim Setup = new(1, 1);
    private static string? _upstream;

    [Test]
    public async Task Writer_MapsADentalReferralOntoTheDentalRowsReferralColumns()
    {
        // Arrange
        var world = await SetupAsync();
        await world.ReferAsync("Extraction", "Urgent", "upper left molar", "Provincial Dental Clinic");

        // Act
        var row = await world.WriteDentalAsync();

        // Assert
        await Assert.That(row.ReferredFor).IsEqualTo("extraction");
        await Assert.That(row.Priority).IsEqualTo("urgent");
        await Assert.That(row.Notes).IsEqualTo("upper left molar");
        await Assert.That(row.Facility).IsEqualTo("Provincial Dental Clinic");
        await Assert.That(await world.UpstreamCountAsync("referrals", world.PatientIdKey)).IsEqualTo(0);
    }

    [Test]
    [Arguments("Perio", "perio")]
    [Arguments(" other ", "other")]
    [Arguments("NOT REFERRED", "not referred")]
    [Arguments("Restorative", "restorative")]
    public async Task Writer_UsesUpstreamsEnumWhenTheTextIsOneOfItsLabels(string text, string label)
    {
        var world = await SetupAsync();
        await world.ReferAsync(text, "Routine", null, null);

        var row = await world.WriteDentalAsync();

        await Assert.That(row.ReferredFor).IsEqualTo(label);
        await Assert.That(row.Priority).IsEqualTo("routine");
        await Assert.That(row.Notes).IsNull();
    }

    [Test]
    public async Task Writer_FreeTextReason_BecomesOther_WithTheTextInFrontOfTheNotes()
    {
        var world = await SetupAsync();
        await world.ReferAsync("Wisdom tooth removal", null, "lower right", null);

        var row = await world.WriteDentalAsync();

        await Assert.That(row.ReferredFor).IsEqualTo("other");
        await Assert.That(row.Notes).IsEqualTo("Wisdom tooth removal: lower right");
        await Assert.That(row.Priority).IsNull();
    }

    [Test]
    public async Task Writer_TheNoReasonText_ComesBackAsAnEmptyReason()
    {
        var world = await SetupAsync();
        await world.ReferAsync(DentalReferralReason.NoReason, null, "call the clinic", "Clinic");

        var row = await world.WriteDentalAsync();

        await Assert.That(row.ReferredFor).IsNull();
        await Assert.That(row.Notes).IsEqualTo("call the clinic");
        await Assert.That(row.Facility).IsEqualTo("Clinic");
    }

    [Test]
    public async Task Writer_SeveralReferrals_TheOldestFillsTheColumns_AndTheOthersAreAppendedToTheNotes()
    {
        var world = await SetupAsync();
        await world.ReferAsync("Perio", "Early", "scaling", "Clinic A");
        await world.ReferAsync("Extraction", "Urgent", "molar", "Clinic B");
        await world.ReferAsync("Restorative", null, null, null);

        var row = await world.WriteDentalAsync();

        await Assert.That(row.ReferredFor).IsEqualTo("perio");
        await Assert.That(row.Priority).IsEqualTo("early");
        await Assert.That(row.Facility).IsEqualTo("Clinic A");
        await Assert.That(row.Notes).IsEqualTo("scaling\nAlso referred for: Extraction\nAlso referred for: Restorative");
    }

    [Test]
    public async Task Writer_CutsTheNotesToUpstreamsVarchar255()
    {
        var world = await SetupAsync();
        await world.ReferAsync("Perio", null, new string('n', 400), new string('f', 255));

        var row = await world.WriteDentalAsync();

        await Assert.That(row.Notes!.Length).IsEqualTo(255);
        await Assert.That(row.Facility!.Length).IsEqualTo(255);
    }

    [Test]
    public async Task Writer_RewritingAfterTheReferralIsDeleted_ClearsTheColumns()
    {
        var world = await SetupAsync();
        var referralId = await world.ReferAsync("Extraction", "Urgent", "molar", "Clinic");
        var written = await world.WriteDentalAsync();

        await using (var db = world.Db())
        {
            db.Referrals.Remove(await db.Referrals.SingleAsync(x => x.Id == referralId));
            await db.SaveChangesAsync();
        }

        var cleared = await world.WriteDentalAsync();

        await Assert.That(written.ReferredFor).IsEqualTo("extraction");
        await Assert.That(cleared.ReferredFor).IsNull();
        await Assert.That(cleared.Priority).IsNull();
        await Assert.That(cleared.Notes).IsNull();
        await Assert.That(cleared.Facility).IsNull();
    }

    [Test]
    public async Task Writer_ADentalKindReferral_IsNeverWrittenToTheReferralsTable()
    {
        var world = await SetupAsync();
        var referralId = await world.ReferAsync($"Marker {world.Suffix}", "Early", null, null);

        // Even when the referral itself is asked for (an outbox row left from before this change), nothing is written.
        await world.WriteAsync(nameof(Referral), referralId);

        await Assert.That(await world.UpstreamReferralsWithTextAsync($"Marker {world.Suffix}")).IsEqualTo(0);
    }

    [Test]
    public async Task Writer_AMedicalReferral_StillGoesToTheReferralsTable_WithItsConsult()
    {
        // Arrange
        var world = await SetupAsync();
        var consultId = await ClinicSetup.CreateConsultAsync(world.Client, world.VisitId, "medical sync");
        var response = await world.Client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = $"Cardiology {world.Suffix}", referralNotes = "murmur" },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        var referralId = ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        // Act
        await world.WriteAsync(nameof(Referral), referralId);

        // Assert
        await using var upstream = new NpgsqlConnection(await UpstreamAsync());
        await upstream.OpenAsync();
        await using var command = new NpgsqlCommand(
            "SELECT referred_for, referral_notes, referral_state::text, consult_id FROM referrals WHERE referred_for = @t",
            upstream
        );
        command.Parameters.AddWithValue("t", $"Cardiology {world.Suffix}");
        await using var reader = await command.ExecuteReaderAsync();
        await Assert.That(await reader.ReadAsync()).IsTrue();
        await Assert.That(reader.GetString(1)).IsEqualTo("murmur");
        await Assert.That(reader.GetString(2)).IsEqualTo("New");
        await Assert.That(reader.IsDBNull(3)).IsFalse();
    }

    [Test]
    public async Task Outbox_ADentalReferralQueuesItsDentalRow_NotAReferralRow_OnCreateChangeAndDelete()
    {
        // Arrange
        var world = await SetupAsync();
        var interceptor = new SyncOutboxInterceptor(new SyncSignal(), TimeProvider.System, enabled: true);
        var referralId = Guid.CreateVersion7();
        try
        {
            // Act
            await using (var db = world.Db(interceptor))
            {
                db.Referrals.Add(new Referral
                {
                    Id = referralId,
                    Kind = ReferralKind.Dental,
                    VisitId = world.VisitId,
                    DentalConsultId = world.DentalConsultId,
                    ReferredFor = "Perio",
                });
                await db.SaveChangesAsync();
            }

            var afterCreate = await world.OutboxAsync(referralId);
            await using (var db = world.Db(interceptor))
            {
                (await db.Referrals.SingleAsync(x => x.Id == referralId)).Priority = ReferralPriority.Urgent;
                await db.SaveChangesAsync();
            }

            var afterChange = await world.OutboxAsync(referralId);
            await using (var db = world.Db(interceptor))
            {
                db.Referrals.Remove(await db.Referrals.SingleAsync(x => x.Id == referralId));
                await db.SaveChangesAsync();
            }

            var afterDelete = await world.OutboxAsync(referralId);

            // Assert: every change rewrites the dental row (never deletes it), and none is queued for the referral.
            await Assert.That(afterCreate.Select(x => (x.EntityType, x.IsDelete)).Distinct().ToArray()).IsEquivalentTo([(nameof(DentalConsult), false)]);
            await Assert.That(afterChange.Count).IsEqualTo(afterCreate.Count + 1);
            await Assert.That(afterDelete.Count).IsEqualTo(afterChange.Count + 1);
            await Assert.That(afterDelete.Any(x => x.EntityType == nameof(Referral))).IsFalse();
            await Assert.That(afterDelete.All(x => !x.IsDelete)).IsTrue();
        }
        finally
        {
            await world.CleanOutboxAsync(referralId);
        }
    }

    [Test]
    public async Task Outbox_AMedicalReferralQueuesItself()
    {
        // Arrange
        var world = await SetupAsync();
        var consultId = await ClinicSetup.CreateConsultAsync(world.Client, world.VisitId, "outbox");
        var interceptor = new SyncOutboxInterceptor(new SyncSignal(), TimeProvider.System, enabled: true);
        var referralId = Guid.CreateVersion7();
        try
        {
            // Act
            await using (var db = world.Db(interceptor))
            {
                db.Referrals.Add(new Referral
                {
                    Id = referralId,
                    VisitId = world.VisitId,
                    ConsultId = consultId,
                    ReferredFor = "Cardiology",
                });
                await db.SaveChangesAsync();
            }

            var queued = await world.OutboxAsync(referralId);

            // Assert
            await Assert.That(queued.Select(x => (x.EntityType, x.IsDelete)).ToArray()).IsEquivalentTo([(nameof(Referral), false)]);
        }
        finally
        {
            await world.CleanOutboxAsync(referralId);
        }
    }

    // ---- Support -----------------------------------------------------------------------------

    private sealed record DentalRow(string? ReferredFor, string? Priority, string? Notes, string? Facility);

    private sealed class World(HttpClient client, Guid patientId, Guid visitId, Guid dentalConsultId, string saBaiConnection, Func<Task<string>> upstreamConnection)
    {
        public HttpClient Client { get; } = client;

        public Guid VisitId { get; } = visitId;

        public Guid DentalConsultId { get; } = dentalConsultId;

        public string Suffix { get; } = ClinicSetup.Suffix();

        /// <summary>Upstream patient id of this world's patient, once written (used to scope counts).</summary>
        public string PatientIdKey => patientId.ToString();

        public AppDbContext Db(params Microsoft.EntityFrameworkCore.Diagnostics.IInterceptor[] interceptors) =>
            new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(saBaiConnection).AddInterceptors(interceptors).Options);

        /// <summary>Creates a dental referral through the API; the oldest is created first.</summary>
        public async Task<Guid> ReferAsync(string referredFor, string? priority, string? notes, string? facility)
        {
            var response = await Client.PostAsJsonAsync(
                "/referrals",
                new { dentalConsultId = DentalConsultId, referredFor, priority, referralNotes = notes, recommendedFacility = facility },
                ApiJson.Options
            );
            response.EnsureSuccessStatusCode();
            await Task.Delay(5); // distinct creation times: the oldest referral decides
            return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        }

        public Task WriteAsync(string entityType, Guid id) => WriteAsync(UpstreamTables.ByEntityType[entityType], id);

        private async Task WriteAsync(SyncTable table, Guid id)
        {
            await using var db = Db();
            await using var upstream = new NpgsqlConnection(await upstreamConnection());
            await upstream.OpenAsync();
            await using var transaction = await upstream.BeginTransactionAsync();
            await new UpstreamSession(db, upstream, transaction).UpsertAsync(table, id);
            await transaction.CommitAsync();
        }

        /// <summary>Sends the dental consult as the sync worker does and reads back its row's referral columns.</summary>
        public async Task<DentalRow> WriteDentalAsync()
        {
            await WriteAsync(nameof(DentalConsult), DentalConsultId);
            await using var db = Db();
            var key = await db.Set<SyncIdMap>().Where(x => x.UpstreamTable == "dental" && x.LocalId == DentalConsultId).Select(x => x.UpstreamId).SingleAsync();
            await using var upstream = new NpgsqlConnection(await upstreamConnection());
            await upstream.OpenAsync();
            await using var command = new NpgsqlCommand(
                "SELECT referred_for::text, referral_priority::text, referral_notes, recommended_facility FROM dental WHERE id = @id",
                upstream
            );
            command.Parameters.AddWithValue("id", int.Parse(key));
            await using var reader = await command.ExecuteReaderAsync();
            await reader.ReadAsync();
            return new DentalRow(
                reader.IsDBNull(0) ? null : reader.GetString(0),
                reader.IsDBNull(1) ? null : reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetString(2),
                reader.IsDBNull(3) ? null : reader.GetString(3)
            );
        }

        public async Task<int> UpstreamCountAsync(string table, string _)
        {
            // Referrals written for this world's visit: through its consults. A dental-only world has none.
            await using var db = Db();
            var visitKey = await db.Set<SyncIdMap>().Where(x => x.UpstreamTable == "visits" && x.LocalId == VisitId).Select(x => x.UpstreamId).SingleAsync();
            await using var upstream = new NpgsqlConnection(await upstreamConnection());
            await upstream.OpenAsync();
            await using var command = new NpgsqlCommand(
                $"SELECT count(*) FROM {table} r JOIN consults c ON c.id = r.consult_id WHERE c.visit_id = @v",
                upstream
            );
            command.Parameters.AddWithValue("v", int.Parse(visitKey));
            return (int)(long)(await command.ExecuteScalarAsync())!;
        }

        public async Task<int> UpstreamReferralsWithTextAsync(string text)
        {
            await using var upstream = new NpgsqlConnection(await upstreamConnection());
            await upstream.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT count(*) FROM referrals WHERE referred_for = @t", upstream);
            command.Parameters.AddWithValue("t", text);
            return (int)(long)(await command.ExecuteScalarAsync())!;
        }

        public async Task<List<SyncOutboxEntry>> OutboxAsync(Guid referralId)
        {
            await using var db = Db();
            return await db.Set<SyncOutboxEntry>()
                .Where(x => x.EntityId == referralId || x.EntityId == DentalConsultId)
                .OrderBy(x => x.Seq)
                .ToListAsync();
        }

        public async Task CleanOutboxAsync(Guid referralId)
        {
            await using var db = Db();
            await db.Set<SyncOutboxEntry>().Where(x => x.EntityId == referralId || x.EntityId == DentalConsultId).ExecuteDeleteAsync();
        }
    }

    private async Task<World> SetupAsync()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"S{suffix.ToUpperInvariant()}");
        var (patientId, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Sync dental {suffix}");
        var saved = await client.PutAsJsonAsync($"/visits/{visitId}/dental", new { chiefComplaint = "sync" }, ApiJson.Options);
        saved.EnsureSuccessStatusCode();
        var dentalId = ClinicSetup.ReadGuid(await saved.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        await UpstreamAsync();
        return new World(client, patientId, visitId, dentalId, await fixture.App.GetConnectionStringAsync("sabai") ?? "", UpstreamAsync);
    }

    private async Task<string> UpstreamAsync()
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
            await ExecuteAsync(
                upstream,
                await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", "upstream-database-schema.sql"))
            );
            // Keys remembered from an earlier session point into the upstream database that was just replaced.
            // Sync is off in the test API, so only these tests write the table.
            await ExecuteAsync((await fixture.App.GetConnectionStringAsync("sabai"))!, "DELETE FROM \"SyncIdMap\"");
            return _upstream = upstream;
        }
        finally
        {
            Setup.Release();
        }
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
