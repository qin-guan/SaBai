using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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
        "consults", "diagnoses", "dental", "dental referrals", "referral partners", "referral runs", "referrals", "ingredients", "brands",
        "stock", "orders", "broadcasts",
    ];

    /// <summary>
    /// Orders upstream has that cannot be imported, each reported on its own: 897005 has no items (legacy), 897006's
    /// items add up to less than the order, 897007's item is held by 897001, 897008's items are of two ingredients.
    /// </summary>
    private static readonly (string, string)[] UnimportableOrders =
        [("orders", "897005"), ("orders", "897006"), ("orders", "897007"), ("orders", "897008")];

    [Test]
    public async Task Import_FromUpstreamDatabase_BackfillsDataAndMedia_ThenASecondRunChangesNothing()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        await using var images = await FakeMediaHost.StartAsync();
        using var host = await BuildServicesAsync();
        var bucket = await UploadUpstreamFileAsync(host.Services);

        var first = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);

        // The dental record without a visit and the four orders that do not fit fail; the other judgment calls are skips.
        await Assert.That(first.Data.Failures.Select(x => (x.Entity, x.Key)).ToArray())
            .IsEquivalentTo(new[] { ("dental", "885003") }.Concat(UnimportableOrders).ToArray());
        var reasons = first.Data.Failures.Where(x => x.Entity == "orders").ToDictionary(x => x.Key, x => x.Reason);
        await Assert.That(reasons["897005"]).Contains("no order_items");
        await Assert.That(reasons["897006"]).Contains("add up to 5 but the order is for 8");
        await Assert.That(reasons["897007"]).Contains("already held by order 897001");
        await Assert.That(reasons["897008"]).Contains("2 different active ingredients");
        await Assert.That(first.Media.Failures.Count).IsEqualTo(0);
        await Assert.That(first.Data["dental"].Fetched).IsEqualTo(3);
        await Assert.That(first.Data["stock"].Fetched).IsEqualTo(14);
        await Assert.That(first.Data["orders"].Fetched).IsEqualTo(10);
        await Assert.That(first.Data["orders"].Failed).IsEqualTo(4);
        await Assert.That(first.Data["referrals"].Fetched).IsEqualTo(3);
        await Assert.That(first.Data["referral runs"].Fetched).IsEqualTo(2);
        await Assert.That(first.Data["referral partners"].Fetched).IsEqualTo(1);
        await Assert.That(first.Data.Notes.Any(x => x.Contains("quantity 0"))).IsTrue();

        // Data that has no SaBai counterpart is counted in the notes, not dropped silently.
        // Orders are imported now; what is left over is counted. stock_changes are not copied (README, Pharmacy).
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream order_items row(s) not imported: stock rows of cancelled orders"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("11 upstream stock_changes row(s) not imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("1 upstream orders row(s) not imported"))).IsFalse();
        await Assert.That(first.Data.Notes).Contains(
            "orders: 3 pending (51 unit(s) reserved on 4 batch(es)), 2 approved (imported as dispensed), 1 cancelled, 4 not imported (see the failures)");
        // 897004 (cancelled), 897010 and 897011 (no logged reservation) are dated by their consult.
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("3 order(s): upstream's orders table has no timestamp"))).IsTrue();
        // 890209 (no order), 890210, 890230 and 890231 (their orders do not fit) stay plain stock with the remark.
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("4 reserved upstream stock row(s) belong to no order that could be imported"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("order reconciliation:") && x.Contains("checked"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsFalse();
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

        await Assert.That(second.Data["orders"].Failed).IsEqualTo(4);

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
        await Assert.That(result.Data.Failures.Select(x => (x.Entity, x.Key)).ToArray())
            .IsEquivalentTo(new[] { ("dental", "885003") }.Concat(UnimportableOrders).ToArray());
        // Orders are planned and checked like a real run (new or already there), but nothing is reserved or saved.
        await Assert.That(result.Data["orders"].Fetched).IsEqualTo(10);
        await Assert.That(result.Data["orders"].Created + result.Data["orders"].Skipped + result.Data["orders"].Updated).IsEqualTo(6);
        await Assert.That(result.Data.Notes).Contains("order reconciliation: not checked in a dry run (nothing was written)");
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
    public async Task ARerun_RestoresTheUpstreamFieldsOfAnImportedDentalReferral_ButKeepsWhatStaffDidWithIt()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        await using var images = await FakeMediaHost.StartAsync();
        using var host = await BuildServicesAsync();
        var bucket = await UploadUpstreamFileAsync(host.Services);
        var first = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);
        var referralId = Ids.DentalReferral(885001);

        await using (var scope = host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            // Staff moved it on in SaBai and changed what upstream holds.
            await db.Referrals.Where(x => x.Id == referralId).ExecuteUpdateAsync(s => s
                .SetProperty(x => x.ReferralState, ReferralState.Completed)
                .SetProperty(x => x.DescriptionOfService, "extraction done")
                .SetProperty(x => x.Priority, ReferralPriority.Routine)
                .SetProperty(x => x.ReferredFor, "Edited in SaBai"), ct);
        }

        var rerun = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);
        var again = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);

        await using var check = host.Services.CreateAsyncScope();
        var read = check.ServiceProvider.GetRequiredService<AppDbContext>();
        var referral = await read.Referrals.SingleAsync(x => x.Id == referralId, ct);
        await Assert.That(first.Data["dental referrals"].Fetched).IsEqualTo(1);
        await Assert.That(rerun.Data["dental referrals"].Updated).IsEqualTo(1);
        await Assert.That(again.Data["dental referrals"].Created + again.Data["dental referrals"].Updated).IsEqualTo(0);
        await Assert.That(referral.ReferredFor).IsEqualTo("Extraction");
        await Assert.That(referral.Priority).IsEqualTo(ReferralPriority.Urgent);
        await Assert.That(referral.ReferralState).IsEqualTo(ReferralState.Completed);
        await Assert.That(referral.DescriptionOfService).IsEqualTo("extraction done");
        // Exactly one referral per dental consult, however often it is imported.
        await Assert.That(await read.Referrals.CountAsync(x => x.DentalConsultId == Ids.Dental(885001), ct)).IsEqualTo(1);
    }

    [Test]
    public async Task UpstreamReferralsWithoutAConsult_AreImportedAsDentalReferralsOfTheirDentalConsult()
    {
        const string variant = "sabai_import_upstream_dental_referrals_fixture";
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        var server = new NpgsqlConnectionStringBuilder(upstream) { Database = "postgres" }.ConnectionString;
        await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {variant} WITH (FORCE)");
        await ExecuteAsync(server, $"CREATE DATABASE {variant}");
        var database = new NpgsqlConnectionStringBuilder(server) { Database = variant }.ConnectionString;
        using var host = await BuildServicesAsync();
        Guid[] added = [Ids.Referral(880004), Ids.Referral(880005), Ids.Referral(880006)];
        try
        {
            foreach (var fixtureFile in new[] { "upstream-database-schema.sql", "upstream-database-seed.sql" })
            {
                await ExecuteAsync(database, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", fixtureFile)));
            }

            // The link to the dental row is found by its foreign key, whatever the column is called.
            await ExecuteAsync(database, "ALTER TABLE referrals ALTER COLUMN consult_id DROP NOT NULL, ADD COLUMN dental_record integer REFERENCES dental (id)");
            // 880004 and 880005: dental 885001, which also has referral columns (not imported again: its priority and
            // facility go on 880004, the first). 880006: dental 885002, no referral columns. 880007: nothing links it.
            await ExecuteAsync(database, """
                INSERT INTO referrals (id, referred_for, referral_state, consult_id, dental_record, created_at) VALUES
                  (880004, 'Extraction', 'New', NULL, 885001, '2025-07-01 03:00:00'),
                  (880005, 'Orthodontics', 'Seen', NULL, 885001, '2025-07-01 04:00:00'),
                  (880006, 'Restorative', 'New', NULL, 885002, '2025-07-02 04:00:00'),
                  (880007, 'Perio', 'New', NULL, NULL, '2025-07-02 05:00:00')
                """);

            // A fresh import: no referral made earlier from the dental columns (another test's import leaves them).
            await using (var cleanup = host.Services.CreateAsyncScope())
            {
                Guid[] columnMade = [Ids.DentalReferral(885001), Ids.DentalReferral(885002)];
                await cleanup.ServiceProvider.GetRequiredService<AppDbContext>().Referrals.Where(x => columnMade.Contains(x.Id)).ExecuteDeleteAsync(ct);
            }

            using var source = new DatabaseUpstreamSource(database);
            var report = new ImportReport();
            await new DataImporter(host.Services, report, dryRun: false, _ => { }).RunAsync(await source.FetchSnapshotAsync(_ => { }, ct), ct);

            await Assert.That(report.Failures.Where(x => x.Entity == "referrals").Select(x => x.Key).ToArray()).IsEquivalentTo(new[] { "880007" });
            await Assert.That(report.Failures.Single(x => x.Key == "880007").Reason).Contains("nothing links it to a dental record");
            await Assert.That(report.Notes.Any(x => x.StartsWith("4 upstream referral(s) have no consult and are taken to be dental referrals") && x.Contains("referrals.dental_record"))).IsTrue();
            await Assert.That(report.Notes.Any(x => x.Contains("dental 885001") && x.Contains("referrals table's are imported"))).IsTrue();

            await using var scope = host.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var first = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880004), ct);
            await Assert.That(first.Kind).IsEqualTo(ReferralKind.Dental);
            await Assert.That(first.ConsultId).IsNull();
            await Assert.That(first.DentalConsultId).IsEqualTo(Ids.Dental(885001));
            await Assert.That(first.VisitId).IsEqualTo(Ids.Visit(820001));
            await Assert.That(first.ReferredFor).IsEqualTo("Extraction");
            await Assert.That(first.Priority).IsEqualTo(ReferralPriority.Urgent);
            await Assert.That(first.RecommendedFacility).IsEqualTo("Database Dental Clinic");
            var second = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880005), ct);
            await Assert.That(second.DentalConsultId).IsEqualTo(Ids.Dental(885001));
            await Assert.That(second.ReferralState).IsEqualTo(ReferralState.Seen);
            await Assert.That(second.Priority).IsNull();
            var other = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(880006), ct);
            await Assert.That(other.Kind).IsEqualTo(ReferralKind.Dental);
            await Assert.That(other.DentalConsultId).IsEqualTo(Ids.Dental(885002));
            await Assert.That(other.VisitId).IsEqualTo(Ids.Visit(820002));
        }
        finally
        {
            await using (var scope = host.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Referrals.Where(x => added.Contains(x.Id)).ExecuteDeleteAsync(ct);
            }

            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {variant} WITH (FORCE)");
        }
    }

    [Test]
    public async Task AnUpstreamAtMigration0046_ItsDentalReferralRowsImport_WithoutDuplicatingOnesImportedFromTheColumns()
    {
        const string variant = "sabai_import_upstream_0046_fixture";
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        var server = new NpgsqlConnectionStringBuilder(upstream) { Database = "postgres" }.ConnectionString;
        await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {variant} WITH (FORCE)");
        await ExecuteAsync(server, $"CREATE DATABASE {variant}");
        var database = new NpgsqlConnectionStringBuilder(server) { Database = variant }.ConnectionString;
        using var host = await BuildServicesAsync();
        var fromColumns = Ids.DentalReferral(885001);
        try
        {
            // First the plain fixture (before 0046): dental 885001's referral comes from its columns. Staff work on it.
            using (var before = new DatabaseUpstreamSource(upstream))
            {
                await new DataImporter(host.Services, new ImportReport(), dryRun: false, _ => { }).RunAsync(await before.FetchSnapshotAsync(_ => { }, ct), ct);
            }

            await using (var scope = host.Services.CreateAsyncScope())
            {
                await scope.ServiceProvider.GetRequiredService<AppDbContext>().Referrals.Where(x => x.Id == fromColumns)
                    .ExecuteUpdateAsync(x => x.SetProperty(r => r.RemarksAtBooth, "Entered in SaBai"), ct);
            }

            // Then the same data after upstream's migration 0046: its backfill makes a referrals row for 885001; a
            // referral made afterwards (885002) gets its row from the trigger. Plus a diagnosis with blank details.
            foreach (var fixtureFile in new[] { "upstream-database-schema.sql", "upstream-database-seed.sql", "upstream-database-dental-referrals.sql" })
            {
                await ExecuteAsync(database, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", fixtureFile)));
            }

            await ExecuteAsync(database, "UPDATE dental SET referred_for = 'perio', referral_notes = 'gums' WHERE id = 885002");
            await ExecuteAsync(database, "INSERT INTO diagnosis (id, details, category, consult_id) VALUES (870099, '', 'Respiratory', 860001)");

            using var source = new DatabaseUpstreamSource(database);
            var report = new ImportReport();
            await new DataImporter(host.Services, report, dryRun: false, _ => { }).RunAsync(await source.FetchSnapshotAsync(_ => { }, ct), ct);

            await Assert.That(report.Failures.Where(x => x.Entity is "referrals" or "diagnoses").Select(x => $"{x.Entity} {x.Key}: {x.Reason}").ToArray()).IsEmpty();
            await Assert.That(report.Notes.Any(x => x.Contains("now updated from upstream's referrals rows"))).IsTrue();
            await using var check = host.Services.CreateAsyncScope();
            var db = check.ServiceProvider.GetRequiredService<AppDbContext>();
            var first = await db.Referrals.Where(x => x.DentalConsultId == Ids.Dental(885001)).ToListAsync(ct);
            await Assert.That(first.Select(x => x.Id).ToArray()).IsEquivalentTo(new[] { fromColumns });
            await Assert.That(first[0].RemarksAtBooth).IsEqualTo("Entered in SaBai");
            await Assert.That(first[0].ReferredFor).IsEqualTo(DentalReferralReason.FromUpstream("extraction"));
            var second = await db.Referrals.SingleAsync(x => x.DentalConsultId == Ids.Dental(885002), ct);
            await Assert.That(second.Kind).IsEqualTo(ReferralKind.Dental);
            // Upstream's trigger writes "Dental" and "perio · routine"; the reason comes from the dental row instead.
            await Assert.That(second.ReferredFor).IsEqualTo(DentalReferralReason.FromUpstream("perio"));
            await Assert.That(second.ReferralSummary).IsNull();
            await Assert.That(second.ReferralNotes).IsEqualTo("gums");
            await Assert.That(second.Priority).IsEqualTo(ReferralPriority.Routine);
            await Assert.That((await db.Diagnoses.SingleAsync(x => x.Id == Ids.Diagnosis(870099), ct)).Details).IsEqualTo("NIL");
        }
        finally
        {
            await using (var scope = host.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.Referrals.Where(x => x.DentalConsultId == Ids.Dental(885002)).ExecuteDeleteAsync(ct);
                await db.Referrals.Where(x => x.Id == fromColumns).ExecuteUpdateAsync(x => x.SetProperty(r => r.RemarksAtBooth, (string?)null), ct);
                await db.Diagnoses.Where(x => x.Id == Ids.Diagnosis(870099)).ExecuteDeleteAsync(ct);
            }

            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {variant} WITH (FORCE)");
        }
    }

    [Test]
    public async Task ARerun_FillsEmptyRegistrationRemarks_ButNeverOverwritesRemarksEnteredInSaBai()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        await using var images = await FakeMediaHost.StartAsync();
        using var host = await BuildServicesAsync();
        var bucket = await UploadUpstreamFileAsync(host.Services);
        await RunAsync(host, upstream, bucket, images.BaseUrl, ct);

        var withUpstreamRemarks = Ids.Visit(820001);
        var blankUpstream = Ids.Visit(820002);
        try
        {
            await using (var scope = host.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                // Staff cleared the first and wrote their own on the second (upstream has none for it).
                await db.Visits.Where(x => x.Id == withUpstreamRemarks).ExecuteUpdateAsync(s => s.SetProperty(x => x.RegistrationRemarks, (string?)null), ct);
                await db.Visits.Where(x => x.Id == blankUpstream).ExecuteUpdateAsync(s => s.SetProperty(x => x.RegistrationRemarks, "Entered in SaBai"), ct);
            }

            var rerun = await RunAsync(host, upstream, bucket, images.BaseUrl, ct);

            await Assert.That(rerun.Data["visits"].Updated).IsEqualTo(1);
            await using var check = host.Services.CreateAsyncScope();
            var read = check.ServiceProvider.GetRequiredService<AppDbContext>();
            await Assert.That(await read.Visits.Where(x => x.Id == withUpstreamRemarks).Select(x => x.RegistrationRemarks).SingleAsync(ct))
                .IsEqualTo("Came with grandmother; walked 2 hours");
            await Assert.That(await read.Visits.Where(x => x.Id == blankUpstream).Select(x => x.RegistrationRemarks).SingleAsync(ct))
                .IsEqualTo("Entered in SaBai");
        }
        finally
        {
            await using var scope = host.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Visits.Where(x => x.Id == blankUpstream).ExecuteUpdateAsync(s => s.SetProperty(x => x.RegistrationRemarks, (string?)null), ct);
        }
    }

    [Test]
    public async Task AnUpstreamDatabaseWithoutMigrations0043And0044_StillImports_AndSaysWhatIsMissing()
    {
        const string old = "sabai_import_upstream_0042_fixture";
        var upstream = await UpstreamConnectionStringAsync();
        var server = new NpgsqlConnectionStringBuilder(upstream) { Database = "postgres" }.ConnectionString;
        await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {old} WITH (FORCE)");
        await ExecuteAsync(server, $"CREATE DATABASE {old}");
        var oldDatabase = new NpgsqlConnectionStringBuilder(server) { Database = old }.ConnectionString;
        try
        {
            await ExecuteAsync(oldDatabase, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", "upstream-database-schema.sql")));
            await ExecuteAsync(oldDatabase, "ALTER TABLE visits DROP COLUMN registration_remarks");
            await ExecuteAsync(oldDatabase, "ALTER TABLE eyesight DROP COLUMN left_eye_degree_after_glasses, DROP COLUMN right_eye_degree_after_glasses, DROP COLUMN low_vision_results");
            await ExecuteAsync(oldDatabase, "INSERT INTO village_codes (id, code, name, color_hex) VALUES (1, 'OLD', 'Old', '#000000')");
            await ExecuteAsync(oldDatabase, "INSERT INTO patients (id, name, gender, drug_allergy, date_of_birth, has_poor_card, has_bs2_card, has_sabai_card, patient_image_public_id) VALUES (1, 'Old Patient', 'male', '', '1990-01-01', false, false, false, '')");
            await ExecuteAsync(oldDatabase, "INSERT INTO visits (id, date, patient_id, village_code_id) VALUES (1, '2025-01-01 00:00:00+00', 1, 1)");
            await ExecuteAsync(oldDatabase, "INSERT INTO eyesight (id, visit_id, left_eye_degree) VALUES (1, 1, '6/9')");
            using var source = new DatabaseUpstreamSource(oldDatabase);

            var snapshot = await source.FetchSnapshotAsync(_ => { }, CancellationToken.None);

            await Assert.That(snapshot.Visits.Single().RegistrationRemarks).IsNull();
            await Assert.That(snapshot.Notes.Any(x => x.Contains("visits.registration_remarks") && x.Contains("0043"))).IsTrue();
            await Assert.That(snapshot.Eyesight.Single().LeftEyeDegree).IsEqualTo("6/9");
            await Assert.That(snapshot.Eyesight.Single().LeftEyeDegreeAfterGlasses).IsNull();
            await Assert.That(snapshot.Notes.Any(x => x.Contains("after-glasses") && x.Contains("0044"))).IsTrue();
            await Assert.That(snapshot.Notes.Any(x => x.Contains("low_vision_results") && x.Contains("0047"))).IsTrue();
            await Assert.That(snapshot.Eyesight.Single().LowVisionResults).IsNull();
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

    [Test]
    public async Task ImportedOrders_ShowUpInTheApiAsAnOrderCreatedThroughItWould()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        using var host = await BuildServicesAsync();
        await ImportDataAsync(host, upstream, ct);
        var pharmacist = await fixture.CreateApiClient().LoginAsync(ClinicApi.PharmacistEmail);

        // The pharmacist queue: the pending order with both batches to take it from (earliest expiry first), its patient and diagnoses.
        var queued = (await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(897001)))!;
        await Assert.That(queued.Patient.GetProperty("name").GetString()).IsEqualTo("Keo Sreymom");
        await Assert.That(queued.Patient.GetProperty("displayId").GetString()).StartsWith("DBV1");
        await Assert.That(queued.Patient.GetProperty("villageCode").GetString()).IsEqualTo("DBV1");
        await Assert.That(ClinicSetup.ReadGuid(queued.Visit, "visitId")).IsEqualTo(Ids.Visit(820001));
        await Assert.That(queued.Visit.GetProperty("diagnoses").EnumerateArray().Select(x => x.GetProperty("details").GetString()))
            .Contains("URTI");
        await Assert.That(queued.Order.GetProperty("quantity").GetInt32()).IsEqualTo(30);
        await Assert.That(queued.Order.GetProperty("medicationName").GetString()).IsEqualTo("Metformin");
        await Assert.That(queued.Order.GetProperty("unitOfMeasurement").GetString()).IsEqualTo("tablet");
        await Assert.That(queued.Order.GetProperty("dosageInstructions").GetString()).IsEqualTo("1 tablet daily");
        var parts = queued.Order.GetProperty("allocations").EnumerateArray()
            .Select(x => (ClinicSetup.ReadGuid(x, "stockId"), x.GetProperty("brandName").GetString(), x.GetProperty("location").GetString(), x.GetProperty("quantity").GetInt32()))
            .ToArray();
        await Assert.That(parts).IsEquivalentTo(new[]
        {
            (Ids.Stock(890202), (string?)"Glucophage", (string?)"Shelf A", 20),
            (Ids.Stock(890205), (string?)"Generic Metformin", (string?)"Shelf B", 10),
        });
        // Approved, cancelled and unimportable orders are not pharmacy work.
        foreach (var id in new[] { 897002, 897003, 897004, 897005, 897006, 897007, 897008 })
        {
            await Assert.That(await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(id))).IsNull();
        }

        // The order endpoints agree: status, links, times, what was handed out.
        var dispensed = (await ImportedOrdersApi.GetOrderAsync(pharmacist, Ids.Order(897002)))!.Value;
        await Assert.That(dispensed.GetProperty("status").GetString()).IsEqualTo("DISPENSED");
        await Assert.That(ClinicSetup.ReadGuid(dispensed, "consultId")).IsEqualTo(Ids.Consult(860002));
        await Assert.That(dispensed.GetProperty("dispensedAt").GetDateTimeOffset()).IsEqualTo(DateTimeOffset.Parse("2025-07-01T09:00:00Z"));
        await Assert.That(dispensed.GetProperty("createdAt").GetDateTimeOffset()).IsEqualTo(DateTimeOffset.Parse("2025-07-01T03:20:00Z"));
        var handedOut = dispensed.GetProperty("allocations").EnumerateArray().Single();
        await Assert.That(ClinicSetup.ReadGuid(handedOut, "stockId")).IsEqualTo(Ids.Stock(890204));
        await Assert.That(handedOut.GetProperty("quantity").GetInt32()).IsEqualTo(10);
        var cancelled = (await ImportedOrdersApi.GetOrderAsync(pharmacist, Ids.Order(897004)))!.Value;
        await Assert.That(cancelled.GetProperty("status").GetString()).IsEqualTo("CANCELLED");
        await Assert.That(cancelled.GetProperty("allocations").GetArrayLength()).IsEqualTo(0);
        await Assert.That(await ImportedOrdersApi.GetOrderAsync(pharmacist, Ids.Order(897005))).IsNull();
        async Task<string[]> OrderIdsAsync(string status) =>
            [.. (await pharmacist.GetFromJsonAsync<JsonElement>($"/orders?status={status}", ApiJson.Options)).EnumerateArray()
                .Select(x => x.GetProperty("id").GetString()!)];
        var imported = new[] { 897001, 897002, 897003, 897004 }.ToDictionary(x => x, x => Ids.Order(x).ToString());
        await Assert.That((await OrderIdsAsync("DISPENSED")).Where(imported.Values.Contains).Order().ToArray())
            .IsEquivalentTo(new[] { imported[897002], imported[897003] }.Order().ToArray());
        await Assert.That((await OrderIdsAsync("CANCELLED")).Where(imported.Values.Contains).ToArray()).IsEquivalentTo(new[] { imported[897004] });
        await Assert.That((await OrderIdsAsync("PENDING")).Where(imported.Values.Contains).ToArray()).IsEquivalentTo(new[] { imported[897001] });

        // Stock reads: reserved units count against what can still be ordered; dispensed batches are empty and not listed.
        async Task<(int, int, int)> Units(int stock)
        {
            var batch = (await ImportedOrdersApi.FindBatchAsync(pharmacist, Ids.Stock(stock)))!.Value;
            return (batch.GetProperty("quantity").GetInt32(), batch.GetProperty("reservedQuantity").GetInt32(), batch.GetProperty("availableQuantity").GetInt32());
        }

        await Assert.That(await Units(890201)).IsEqualTo((200, 0, 200));
        await Assert.That(await Units(890202)).IsEqualTo((20, 20, 0));
        await Assert.That(await Units(890205)).IsEqualTo((10, 10, 0));
        await Assert.That(await Units(890208)).IsEqualTo((15, 0, 15));
        await Assert.That(await Units(890209)).IsEqualTo((7, 0, 7));
        foreach (var gone in new[] { 890204, 890206, 890207, 890203 })
        {
            await Assert.That(await ImportedOrdersApi.FindBatchAsync(pharmacist, Ids.Stock(gone))).IsNull();
        }

        // Medication history lists each dispensed order once, as the order, and not again as a quantity adjustment.
        var glucophage = await ImportedOrdersApi.HistoryAsync(pharmacist, Ids.Brand(890101));
        var generic = await ImportedOrdersApi.HistoryAsync(pharmacist, Ids.Brand(890102));
        List<(string Kind, string Actor, string Patient, int Change)> At(List<JsonElement> history, string time) =>
            [.. history.Where(x => x.GetProperty("date").GetDateTimeOffset() == DateTimeOffset.Parse(time))
                .Select(x => (x.GetProperty("kind").GetString()!, x.GetProperty("actorName").GetString()!, x.GetProperty("patientName").GetString()!, x.GetProperty("quantityChanged").GetInt32()))];
        await Assert.That(At(glucophage, "2025-07-01T09:00:00Z")).IsEquivalentTo(new[] { ("order", "Nurse Kosal", "Lim Rithy", -10) });
        await Assert.That(At(glucophage, "2025-07-02T10:00:00Z")).IsEquivalentTo(new[] { ("order", "Dr Bopha", "Keo Sreymom", -6) });
        await Assert.That(At(generic, "2025-07-02T10:00:00Z")).IsEquivalentTo(new[] { ("order", "Dr Bopha", "Keo Sreymom", -4) });

        // A batch's change log: entered at the time its units were set aside, then dispensed to the patient.
        var log = await ImportedOrdersApi.ChangesAsync(pharmacist, Ids.Stock(890204));
        var dispensing = log.Single(x => x.GetProperty("kind").GetString() == "dispensed");
        await Assert.That(dispensing.GetProperty("quantityChange").GetInt32()).IsEqualTo(-10);
        await Assert.That(dispensing.GetProperty("quantityAfter").GetInt32()).IsEqualTo(0);
        await Assert.That(dispensing.GetProperty("userName").GetString()).IsEqualTo("Nurse Kosal");
        await Assert.That(ClinicSetup.ReadGuid(dispensing.GetProperty("dispensing"), "orderId")).IsEqualTo(Ids.Order(897002));
        await Assert.That(dispensing.GetProperty("dispensing").GetProperty("patientName").GetString()).IsEqualTo("Lim Rithy");
        await Assert.That(log.Count(x => x.GetProperty("kind").GetString() == "created" && x.GetProperty("field").GetString() == "quantity")).IsEqualTo(1);
        await Assert.That(log.Any(x => x.GetProperty("kind").GetString() is "adjustment" or "edit")).IsFalse();
    }

    [Test]
    public async Task WhatSaBaiDidToAnImportedOrder_IsNeverUndoneByAReRun()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        using var host = await BuildServicesAsync();
        var firstRun = await ImportDataAsync(host, upstream, ct);
        var firstLog = string.Join(" // ", LastImportLog.ToArray());
        var pharmacist = await fixture.CreateApiClient().LoginAsync(ClinicApi.PharmacistEmail);

        // 897010 and 897011 are still pending upstream. The pharmacist dispenses one and cancels the other (if an earlier
        // session of this shared database already did, they are in that state).
        async Task ResolveAsync(int order, string status)
        {
            var current = (await ImportedOrdersApi.GetOrderAsync(pharmacist, Ids.Order(order)))!.Value.GetProperty("status").GetString();
            if (current == "PENDING")
            {
                var response = await pharmacist.PatchAsJsonAsync($"/orders/{Ids.Order(order)}", new { status }, ApiJson.Options);
                response.EnsureSuccessStatusCode();
            }
        }

        await ResolveAsync(897010, "DISPENSED");
        await ResolveAsync(897011, "CANCELLED");
        async Task<(int Orders, int Changes)> SnapshotAsync()
        {
            await using var scope = host.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var stocks = new[] { Ids.Stock(890220), Ids.Stock(890221) };
            return (await db.Orders.CountAsync(x => x.Id == Ids.Order(897010) || x.Id == Ids.Order(897011)),
                await db.StockChanges.CountAsync(x => stocks.Contains(x.StockId)));
        }

        var before = await SnapshotAsync();

        var rerun = await ImportDataAsync(host, upstream, ct);

        // Nothing was created or changed: the dispensed order is not pending again, the cancelled one reserves nothing,
        // and the batches keep the quantities SaBai's own dispensing and cancelling left (no units put back, none reserved).
        // The four orders that cannot be imported fail on every run. No other order may fail on the first one,
        // whether the database is empty (approved orders then need their batches first) or not.
        await Assert.That(firstRun["orders"].Failed).IsEqualTo(4);
        var why = $"first run orders: created {firstRun["orders"].Created}, updated {firstRun["orders"].Updated}, skipped {firstRun["orders"].Skipped}, failed {firstRun["orders"].Failed}; "
            + $"re-run orders: created {rerun["orders"].Created}, updated {rerun["orders"].Updated}, skipped {rerun["orders"].Skipped}, failed {rerun["orders"].Failed}; "
            + $"first failures: {string.Join(" | ", firstRun.Failures.Where(x => x.Entity == "orders").Select(x => $"{x.Key}: {x.Reason}"))}; "
            + $"first stock failures: {string.Join(" | ", firstRun.Failures.Where(x => x.Entity != "orders").Select(x => $"{x.Entity} {x.Key}: {x.Reason}"))}; "
            + $"re-run failures: {string.Join(" | ", rerun.Failures.Where(x => x.Entity == "orders").Select(x => $"{x.Key}: {x.Reason}"))}; "
            + $"first run log: {firstLog}; "
            + $"first stock: created {firstRun["stock"].Created}, updated {firstRun["stock"].Updated}, skipped {firstRun["stock"].Skipped}, failed {firstRun["stock"].Failed}, fetched {firstRun["stock"].Fetched}; "
            + $"first stock notes: {string.Join(" | ", firstRun.Notes.Where(x => x.StartsWith("stock") || x.Contains("empty") || x.Contains("dispensed")))}; "
            + $"first notes: {string.Join(" | ", firstRun.Notes.Where(x => x.Contains("order")))}; re-run notes: {string.Join(" | ", rerun.Notes.Where(x => x.Contains("order")))}";
        await Assert.That(rerun["orders"].Created + rerun["orders"].Updated).IsEqualTo(0).Because(why);
        await Assert.That(rerun["stock"].Created + rerun["stock"].Updated).IsEqualTo(0);
        await Assert.That(rerun["orders"].Failed).IsEqualTo(4);
        await Assert.That(rerun.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsFalse();
        await Assert.That(await SnapshotAsync()).IsEqualTo(before);
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var dispensed = await db.Orders.Include(x => x.Allocations).SingleAsync(x => x.Id == Ids.Order(897010));
        await Assert.That(dispensed.Status).IsEqualTo(OrderStatus.Dispensed);
        await Assert.That(dispensed.DispensedById).IsNotNull();
        await Assert.That(dispensed.Allocations.Select(x => (x.StockId, x.Quantity)).ToArray()).IsEquivalentTo(new[] { (Ids.Stock(890220), 12) });
        var emptied = await db.MedicationStocks.SingleAsync(x => x.Id == Ids.Stock(890220));
        await Assert.That((emptied.Quantity, emptied.ReservedQuantity)).IsEqualTo((0, 0));
        var cancelled = await db.Orders.Include(x => x.Allocations).SingleAsync(x => x.Id == Ids.Order(897011));
        await Assert.That(cancelled.Status).IsEqualTo(OrderStatus.Cancelled);
        await Assert.That(cancelled.Allocations).IsEmpty();
        var released = await db.MedicationStocks.SingleAsync(x => x.Id == Ids.Stock(890221));
        await Assert.That((released.Quantity, released.ReservedQuantity)).IsEqualTo((9, 0));
        await Assert.That(await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(897010))).IsNull();
        await Assert.That(await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(897011))).IsNull();
    }

    [Test]
    public async Task ReconciliationCheck_NotesABatchWhoseReservationDoesNotMatchItsOrders()
    {
        var ct = CancellationToken.None;
        var upstream = await UpstreamConnectionStringAsync();
        using var host = await BuildServicesAsync();
        await ImportDataAsync(host, upstream, ct);
        await SetReservedAsync(host, 890205, 9);
        try
        {
            var report = await ImportDataAsync(host, upstream, ct);

            // Reserved 9, but order 897001 allocates 10 of it: noted by the batch's upstream id, and the import left it alone.
            await Assert.That(report.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM") && x.Contains("upstream stock 890205")
                && x.Contains("9 reserved but pending orders allocate 10"))).IsTrue();
            await Assert.That(report.Notes.Count(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsEqualTo(1);
            await Assert.That(report.Notes.Any(x => x.StartsWith("order reconciliation: 1 problem(s)"))).IsTrue();
        }
        finally
        {
            await SetReservedAsync(host, 890205, 10);
        }

        var healthy = await ImportDataAsync(host, upstream, ct);
        await Assert.That(healthy.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsFalse();
    }

    private static async Task SetReservedAsync(IHost host, int upstreamStock, int reserved)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var id = Ids.Stock(upstreamStock);
        await db.Database.ExecuteSqlAsync($"""UPDATE "MedicationStocks" SET "ReservedQuantity" = {reserved} WHERE "Id" = {id}""");
    }

    [Test]
    public async Task WhenUpstreamResolvesOrders_AReRunFollowsForward_ButOnlyWhereSaBaiHasNotMovedOn()
    {
        // A private upstream database with fresh ids, so nothing a session left in the shared SaBai database interferes.
        var ct = CancellationToken.None;
        var o = Random.Shared.Next(1_000, 900_000) * 20;
        var name = $"sabai_import_upstream_forward_{o}";
        var shared = await UpstreamConnectionStringAsync();
        var server = new NpgsqlConnectionStringBuilder(shared) { Database = "postgres" }.ConnectionString;
        await ExecuteAsync(server, $"CREATE DATABASE {name}");
        var forward = new NpgsqlConnectionStringBuilder(server) { Database = name }.ConnectionString;
        try
        {
            await ExecuteAsync(forward, await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", "upstream-database-schema.sql")));
            const string doctor = "8a100000-0000-4000-8000-000000000001";
            const string pharmacy = "8a100000-0000-4000-8000-000000000002";
            string Reserve(int stock, string by, string at) =>
                $"INSERT INTO stock_changes (stock_id, field, previous_value, new_value, user_id, created_at) VALUES ({o + stock}, 'stock_status', 'active', 'reserved', '{by}', '{at}');";
            await ExecuteAsync(forward, $"""
                INSERT INTO users (id, name) VALUES ('{doctor}', 'Forward Doctor'), ('{pharmacy}', 'Forward Pharmacist');
                INSERT INTO village_codes (id, code, name, color_hex, is_visible, created_at, updated_at) VALUES ({o}, 'FWD{o}', 'Forward', '#111111', true, '2025-01-01', '2025-01-01');
                INSERT INTO patients (id, name, gender, drug_allergy, date_of_birth, has_poor_card, has_bs2_card, has_sabai_card, patient_image_public_id)
                  VALUES ({o + 1}, 'Forward Patient', 'male', '', '1990-01-01 00:00:00+00', false, false, false, '');
                INSERT INTO visits (id, date, patient_id, village_code_id) VALUES ({o + 2}, '2025-08-01 01:00:00+00', {o + 1}, {o});
                INSERT INTO consults (id, date, past_medical_history, consultation, treatment_plan, doctor_id, visit_id)
                  VALUES ({o + 3}, '2025-08-01 02:00:00+00', 'none', 'cough', 'syrup', '{doctor}', {o + 2});
                INSERT INTO medication_active_ingredients (id, name, unit_of_measurement, fall_below) VALUES ({o + 4}, 'Forward Drug', 'tablet', 1);
                INSERT INTO medication_brands (id, name, active_ingredient_id) VALUES ({o + 5}, 'Forward Brand', {o + 4});
                SET app.bypass_triggers = 'true';
                -- a (6), b (4), c (5), d (3), f (3) are reserved for pending orders A to D and F; g is spare active stock.
                INSERT INTO medication_stock (id, medication_brand_id, quantity, expiry, location, stock_status) VALUES
                  ({o + 10}, {o + 5}, 6, '2027-01-01', 'A', 'reserved'), ({o + 11}, {o + 5}, 4, '2027-01-01', 'B', 'reserved'),
                  ({o + 12}, {o + 5}, 5, '2027-01-01', 'C', 'reserved'), ({o + 13}, {o + 5}, 3, '2027-01-01', 'D', 'reserved'),
                  ({o + 14}, {o + 5}, 3, '2027-01-01', 'F', 'reserved'), ({o + 15}, {o + 5}, 10, '2027-06-01', 'G', 'active');
                RESET app.bypass_triggers;
                INSERT INTO orders (id, consult_id, dosage_instructions, status, quantity) VALUES
                  ({o + 20}, {o + 3}, 'A', 'PENDING', 6), ({o + 21}, {o + 3}, 'B', 'PENDING', 4), ({o + 22}, {o + 3}, 'C', 'PENDING', 5),
                  ({o + 23}, {o + 3}, 'D', 'PENDING', 3), ({o + 24}, {o + 3}, 'F', 'PENDING', 3);
                INSERT INTO order_items (order_id, stock_id) VALUES ({o + 20}, {o + 10}), ({o + 21}, {o + 11}), ({o + 22}, {o + 12}), ({o + 23}, {o + 13}), ({o + 24}, {o + 14});
                {Reserve(10, doctor, "2025-08-01 02:10:00")}{Reserve(11, doctor, "2025-08-01 02:10:00")}{Reserve(12, doctor, "2025-08-01 02:10:00")}
                {Reserve(13, doctor, "2025-08-01 02:10:00")}{Reserve(14, doctor, "2025-08-01 02:10:00")}
                """);

            using var host = await BuildServicesAsync();
            var first = await ImportDataAsync(host, forward, ct);
            await Assert.That(first.FailureCount).IsEqualTo(0);
            await Assert.That(first["orders"].Created).IsEqualTo(5);

            // SaBai moves on: D is dispensed, F is re-allocated to the spare batch g (both through the API).
            var pharmacist = await fixture.CreateApiClient().LoginAsync(ClinicApi.PharmacistEmail);
            (await pharmacist.PatchAsJsonAsync($"/orders/{Ids.Order(o + 23)}", new { status = "DISPENSED" }, ApiJson.Options)).EnsureSuccessStatusCode();
            (await pharmacist.PutAsJsonAsync($"/orders/{Ids.Order(o + 24)}/allocations",
                new { allocations = new[] { new { stockId = Ids.Stock(o + 15), quantity = 3 } } }, ApiJson.Options)).EnsureSuccessStatusCode();

            // Upstream moves on: A approved (a's units leave), B cancelled and its row edited afterwards (4 -> 2),
            // D and F approved too. C is still pending.
            await ExecuteAsync(forward, $"""
                SET app.bypass_triggers = 'true';
                UPDATE medication_stock SET stock_status = 'dispensed' WHERE id IN ({o + 10}, {o + 13}, {o + 14});
                UPDATE medication_stock SET stock_status = 'active', quantity = 2 WHERE id = {o + 11};
                RESET app.bypass_triggers;
                UPDATE orders SET status = 'APPROVED' WHERE id IN ({o + 20}, {o + 23}, {o + 24});
                UPDATE orders SET status = 'CANCELLED' WHERE id = {o + 21};
                INSERT INTO stock_changes (stock_id, field, previous_value, new_value, user_id, created_at) VALUES
                  ({o + 10}, 'stock_status', 'reserved', 'dispensed', '{pharmacy}', '2025-08-02 03:00:00');
                """);

            var second = await ImportDataAsync(host, forward, ct);

            // A and B moved forward; D (SaBai dispensed it first), C (still pending) and F (re-allocated in SaBai) did not.
            await Assert.That(second.FailureCount).IsEqualTo(0);
            await Assert.That(second["orders"].Updated).IsEqualTo(2);
            await Assert.That(second["orders"].Created).IsEqualTo(0);
            await Assert.That(second.Notes.Any(x => x.StartsWith($"order {o + 24}: approved upstream, but its allocations were changed in SaBai"))).IsTrue();
            await Assert.That(second.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsFalse();
            await using var scope = host.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            async Task<Order> OrderAsync(int offset) => await db.Orders.Include(x => x.Allocations).Include(x => x.DispensedBy).SingleAsync(x => x.Id == Ids.Order(o + offset));
            async Task<(int, int)> UnitsAsync(int offset)
            {
                var batch = await db.MedicationStocks.AsNoTracking().SingleAsync(x => x.Id == Ids.Stock(o + offset));
                return (batch.Quantity, batch.ReservedQuantity);
            }

            var a = await OrderAsync(20);
            await Assert.That(a.Status).IsEqualTo(OrderStatus.Dispensed);
            await Assert.That(a.DispensedAt).IsEqualTo(DateTimeOffset.Parse("2025-08-02T03:00:00Z"));
            await Assert.That(a.DispensedBy!.Nickname).IsEqualTo("Forward Pharmacist");
            await Assert.That(await UnitsAsync(10)).IsEqualTo((0, 0));
            await Assert.That(await db.StockChanges.CountAsync(x => x.OrderId == a.Id)).IsEqualTo(1);
            var b = await OrderAsync(21);
            await Assert.That(b.Status).IsEqualTo(OrderStatus.Cancelled);
            await Assert.That(b.Allocations).IsEmpty();
            // Released first, then brought to upstream's edited 2 (the other way round it would break the reservation).
            await Assert.That(await UnitsAsync(11)).IsEqualTo((2, 0));
            var c = await OrderAsync(22);
            await Assert.That(c.Status).IsEqualTo(OrderStatus.Pending);
            await Assert.That(await UnitsAsync(12)).IsEqualTo((5, 5));
            var d = await OrderAsync(23);
            await Assert.That(d.Status).IsEqualTo(OrderStatus.Dispensed);
            // A real account (the pharmacist's), not an import placeholder.
            await Assert.That(d.DispensedBy!.PasswordHash).IsNotNull();
            await Assert.That(await UnitsAsync(13)).IsEqualTo((0, 0));
            await Assert.That(await db.StockChanges.CountAsync(x => x.OrderId == d.Id)).IsEqualTo(1);
            var f = await OrderAsync(24);
            await Assert.That(f.Status).IsEqualTo(OrderStatus.Pending);
            await Assert.That(f.Allocations.Select(x => (x.StockId, x.Quantity)).ToArray()).IsEquivalentTo(new[] { (Ids.Stock(o + 15), 3) });
            await Assert.That(await UnitsAsync(14)).IsEqualTo((3, 0));
            await Assert.That(await UnitsAsync(15)).IsEqualTo((10, 3));

            // And a third run has nothing left to do.
            var third = await ImportDataAsync(host, forward, ct);
            await Assert.That(third.FailureCount).IsEqualTo(0);
            await Assert.That(third["orders"].Created + third["orders"].Updated).IsEqualTo(0);
            await Assert.That(third["stock"].Created + third["stock"].Updated).IsEqualTo(0);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(server, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    /// <summary>What the last <see cref="ImportDataAsync"/> logged (these tests run one after another).</summary>
    private static List<string> LastImportLog = [];

    private static async Task<ImportReport> ImportDataAsync(IHost host, string upstream, CancellationToken ct, bool dryRun = false)
    {
        using var source = new DatabaseUpstreamSource(upstream);
        var data = new ImportReport();
        var lines = new List<string>();
        LastImportLog = lines;
        await new DataImporter(host.Services, data, dryRun, line => { lock (lines) { lines.Add(line); } }).RunAsync(await source.FetchSnapshotAsync(_ => { }, ct), ct);
        return data;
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

        // Registration remarks (upstream #522) are trimmed; blank ones are empty.
        await Assert.That((await db.Visits.SingleAsync(x => x.Id == Ids.Visit(820001))).RegistrationRemarks)
            .IsEqualTo("Came with grandmother; walked 2 hours");
        await Assert.That((await db.Visits.SingleAsync(x => x.Id == Ids.Visit(820002))).RegistrationRemarks).IsNull();

        // Acuity after glasses (upstream #532, migration 0044).
        var eyesight = await db.Eyesights.SingleAsync(x => x.Id == Ids.Eyesight(840001));
        await Assert.That(eyesight.LeftEyeDegreeAfterGlasses).IsEqualTo("6/6");
        await Assert.That(eyesight.RightEyeDegreeAfterGlasses).IsEqualTo("6/5");
        // Low-vision checks (upstream #545, migration 0047), read from upstream's camelCase jsonb.
        await Assert.That(eyesight.LowVisionResults!.RightEyeDegree!.Fingers).IsEqualTo(false);
        await Assert.That(eyesight.LowVisionResults.RightEyeDegree.Hand).IsEqualTo(true);
        await Assert.That(eyesight.LowVisionResults.RightEyeDegree.Light).IsNull();
        await Assert.That(eyesight.LowVisionResults.LeftEyeDegree).IsNull();

        // Dental (one per visit upstream): history, examination, treatment, referral and the photo.
        var dental = await db.DentalConsults.Include(x => x.Attachments).SingleAsync(x => x.VisitId == Ids.Visit(820001));
        await Assert.That(dental.Id).IsEqualTo(Ids.Dental(885001));
        await Assert.That(dental.Diagnoses).IsEquivalentTo(new[] { "Dental caries", "Gingivitis" });
        await Assert.That(dental.BrushingFrequency).IsEqualTo(BrushingFrequency.MoreThanTwiceADay);
        await Assert.That(dental.Lymphadenopathy).IsEqualTo(Lymphadenopathy.NotAssessed);
        await Assert.That(dental.Caries).IsEqualTo(CariesStatus.NonCavitated);
        await Assert.That(dental.FacialSwelling).IsEqualTo(AbsentPresent.Present);
        await Assert.That(dental.Calculus).IsEqualTo(AbsentPresent.Absent);
        await Assert.That(dental.FluorideDone).IsEqualTo(true);
        await Assert.That(dental.FluorideToothNumbers).IsEqualTo("11, 21");
        await Assert.That(dental.FluorideOperator).IsEqualTo("Dr Bopha");
        await Assert.That(dental.SdfDone).IsEqualTo(false);
        await Assert.That(dental.ChiefComplaint).IsEqualTo("toothache");
        // The referral columns became a Dental-kind referral of the consult, with an id derived from the dental id.
        var dentalReferral = await db.Referrals.SingleAsync(x => x.DentalConsultId == dental.Id);
        await Assert.That(dentalReferral.Id).IsEqualTo(Ids.DentalReferral(885001));
        await Assert.That(dentalReferral.Kind).IsEqualTo(ReferralKind.Dental);
        await Assert.That(dentalReferral.VisitId).IsEqualTo(Ids.Visit(820001));
        await Assert.That(dentalReferral.ConsultId).IsNull();
        await Assert.That(dentalReferral.ReferredFor).IsEqualTo("Extraction");
        await Assert.That(dentalReferral.Priority).IsEqualTo(ReferralPriority.Urgent);
        await Assert.That(dentalReferral.ReferralNotes).IsEqualTo("upper left molar");
        await Assert.That(dentalReferral.RecommendedFacility).IsEqualTo("Database Dental Clinic");
        await Assert.That(dentalReferral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T02:30:00Z"));
        await Assert.That(dental.RecordedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T02:30:00Z"));
        // Mouth photo -> the copied file; attachment -> a DentalAttachment on the copied file.
        await Assert.That(dental.ImageFileId).IsEqualTo(Ids.File(899001));
        await Assert.That(dental.Attachments.Select(x => x.FileId)).IsEquivalentTo(new[] { Ids.File(899003) });
        await Assert.That(dental.Attachments.Single().Id).IsEqualTo(Ids.DentalAttachment(820001, 899003));
        var second = await db.DentalConsults.Include(x => x.Attachments).SingleAsync(x => x.Id == Ids.Dental(885002));
        // 'not referred' with no notes and no facility records no referral (a priority alone does not make one).
        await Assert.That(await db.Referrals.AnyAsync(x => x.DentalConsultId == second.Id)).IsFalse();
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
        await Assert.That(referral.Kind).IsEqualTo(ReferralKind.Medical);
        await Assert.That(referral.ConsultId).IsEqualTo(Ids.Consult(860002));
        await Assert.That(referral.VisitId).IsEqualTo(Ids.Visit(820002));
        await Assert.That(referral.DentalConsultId).IsNull();
        await Assert.That(referral.Priority).IsNull();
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

        // Stock: every row but the empty split parent is a batch. Rows held by an imported order are active batches whose
        // units the order reserves (pending) or dispensed (approved: quantity 0, the allocation records what left).
        var stock = await db.MedicationStocks
            .Where(x => new[] { Ids.Brand(890101), Ids.Brand(890102), Ids.Brand(890103) }.Contains(x.MedicationBrandId))
            .ToDictionaryAsync(x => x.Id);
        await Assert.That(stock.Keys.Order().ToArray()).IsEquivalentTo(
            new[] { 890201, 890202, 890204, 890205, 890206, 890207, 890208, 890209, 890210, 890220, 890221, 890230, 890231 }
                .Select(Ids.Stock).Order().ToArray());
        await Assert.That(stock.ContainsKey(Ids.Stock(890203))).IsFalse();
        await Assert.That(stock.Values.All(x => x.ReservedQuantity >= 0 && x.ReservedQuantity <= x.Quantity)).IsTrue();
        await Assert.That(stock.Values.All(x => x.StockStatus == StockStatus.Active)).IsTrue();
        // (quantity on hand, reserved)
        var expectedUnits = new Dictionary<int, (int, int)>
        {
            [890201] = (200, 0), [890202] = (20, 20), [890205] = (10, 10), [890204] = (0, 0), [890206] = (0, 0), [890207] = (0, 0),
            [890208] = (15, 0), [890209] = (7, 0), [890210] = (5, 0), [890230] = (2, 0), [890231] = (2, 0),
        };
        foreach (var (upstreamId, units) in expectedUnits)
        {
            await Assert.That((stock[Ids.Stock(upstreamId)].Quantity, stock[Ids.Stock(upstreamId)].ReservedQuantity)).IsEqualTo(units);
        }

        // Held by an imported order: upstream's remark only. Reserved for an order that is not imported: the remark says so.
        await Assert.That(stock[Ids.Stock(890202)].Remarks).IsEqualTo("for order");
        await Assert.That(stock[Ids.Stock(890205)].Remarks).IsNull();
        foreach (var plain in new[] { 890209, 890210, 890230, 890231 })
        {
            await Assert.That(stock[Ids.Stock(plain)].Remarks).IsEqualTo(UpstreamMapper.ReservedRemark);
        }

        // timestamp without time zone columns are taken as UTC.
        await Assert.That(stock[Ids.Stock(890201)].Expiry).IsEqualTo(DateTimeOffset.Parse("2027-01-01T00:00:00Z"));
        await Assert.That(stock[Ids.Stock(890205)].MedicationBrandId).IsEqualTo(Ids.Brand(890102));

        await AssertOrdersAsync(db);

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

    private static async Task AssertOrdersAsync(AppDbContext db)
    {
        var imported = new[] { 897001, 897002, 897003, 897004, 897010, 897011 }.Select(Ids.Order).ToArray();
        var orders = await db.Orders.Include(x => x.Allocations).Include(x => x.DispensedBy)
            .Where(x => imported.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
        // The four that do not fit are not there.
        var unimportable = new[] { 897005, 897006, 897007, 897008 }.Select(Ids.Order).ToArray();
        await Assert.That(await db.Orders.AnyAsync(x => unimportable.Contains(x.Id))).IsFalse();
        await Assert.That(orders.Count).IsEqualTo(6);
        (Guid, int)[] Allocated(int id) =>
            [.. orders[Ids.Order(id)].Allocations.OrderBy(x => x.StockId).Select(x => (x.StockId, x.Quantity))];
        (Guid, int)[] Units(params (int Stock, int Quantity)[] rows) =>
            [.. rows.Select(x => (Ids.Stock(x.Stock), x.Quantity)).OrderBy(x => x.Item1)];

        // Pending, two items over two brands: the batches upstream reserved, created when its stock was reserved.
        var pending = orders[Ids.Order(897001)];
        await Assert.That(pending.Status).IsEqualTo(OrderStatus.Pending);
        await Assert.That(pending.ConsultId).IsEqualTo(Ids.Consult(860001));
        await Assert.That(pending.MedicationActiveIngredientId).IsEqualTo(Ids.Ingredient(890001));
        await Assert.That(pending.Quantity).IsEqualTo(30);
        await Assert.That(pending.DosageInstructions).IsEqualTo("1 tablet daily");
        await Assert.That(pending.Remarks).IsNull();
        await Assert.That(pending.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T03:10:00Z"));
        await Assert.That(pending.DispensedAt).IsNull();
        await Assert.That(pending.DispensedById).IsNull();
        await Assert.That(Allocated(897001)).IsEquivalentTo(Units((890202, 20), (890205, 10)));

        // Approved becomes dispensed, with who and when upstream's stock log says.
        var single = orders[Ids.Order(897002)];
        await Assert.That(single.Status).IsEqualTo(OrderStatus.Dispensed);
        await Assert.That(single.ConsultId).IsEqualTo(Ids.Consult(860002));
        await Assert.That(single.DosageInstructions).IsEqualTo("after meals");
        await Assert.That(single.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T03:20:00Z"));
        await Assert.That(single.DispensedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T09:00:00Z"));
        await Assert.That(single.DispensedBy!.Nickname).IsEqualTo("Nurse Kosal");
        await Assert.That(Allocated(897002)).IsEquivalentTo(Units((890204, 10)));
        var multi = orders[Ids.Order(897003)];
        await Assert.That(multi.Status).IsEqualTo(OrderStatus.Dispensed);
        await Assert.That(multi.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-02T04:30:00Z"));
        await Assert.That(multi.DispensedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-02T10:00:00Z"));
        await Assert.That(multi.DispensedBy!.Nickname).IsEqualTo("Dr Bopha");
        await Assert.That(Allocated(897003)).IsEquivalentTo(Units((890206, 6), (890207, 4)));

        // Cancelled: holds nothing (its rows are back on the shelf), dated by its consult.
        var cancelled = orders[Ids.Order(897004)];
        await Assert.That(cancelled.Status).IsEqualTo(OrderStatus.Cancelled);
        await Assert.That(cancelled.Quantity).IsEqualTo(15);
        await Assert.That(cancelled.Allocations).IsEmpty();
        await Assert.That(cancelled.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T03:00:00Z"));

        // Dispensing wrote what the API writes: the batch's creation (from the time its units were set aside), then one
        // quantity row per allocation tagged with the order, by the user who approved it at that time.
        var rows = await db.StockChanges.Where(x => x.StockId == Ids.Stock(890204)).OrderBy(x => x.CreatedAt).ToListAsync();
        var created = rows.Where(x => x.OrderId == null).ToList();
        await Assert.That(created.Select(x => x.CreatedAt).Distinct().ToArray()).IsEquivalentTo(new[] { DateTimeOffset.Parse("2025-07-01T03:20:00Z") });
        await Assert.That(created.Single(x => x.Field == StockChangeField.Quantity).NewValue).IsEqualTo("10");
        var dispensing = rows.Single(x => x.OrderId == Ids.Order(897002));
        await Assert.That((dispensing.Field, dispensing.PreviousValue, dispensing.NewValue)).IsEqualTo((StockChangeField.Quantity, "10", "0"));
        await Assert.That(dispensing.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-07-01T09:00:00Z"));
        await Assert.That(dispensing.UserId).IsEqualTo(single.DispensedById);
        await Assert.That(await db.StockChanges.CountAsync(x => x.OrderId == Ids.Order(897003))).IsEqualTo(2);
        await Assert.That(await db.StockChanges.CountAsync(x => x.OrderId == Ids.Order(897001) || x.OrderId == Ids.Order(897004))).IsEqualTo(0);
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
            ["stock"] = await db.MedicationStocks.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["stock changes"] = await db.StockChanges.CountAsync(x => x.StockId.CompareTo(end) < 0),
            ["reserved units"] = await db.MedicationStocks.Where(x => x.Id.CompareTo(end) < 0).SumAsync(x => x.ReservedQuantity),
            ["on hand units"] = await db.MedicationStocks.Where(x => x.Id.CompareTo(end) < 0).SumAsync(x => x.Quantity),
            ["orders"] = await db.Orders.CountAsync(x => x.Id.CompareTo(end) < 0),
            ["pending orders"] = await db.Orders.CountAsync(x => x.Id.CompareTo(end) < 0 && x.Status == OrderStatus.Pending),
            ["allocations"] = await db.OrderAllocations.CountAsync(x => x.OrderId.CompareTo(end) < 0),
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
