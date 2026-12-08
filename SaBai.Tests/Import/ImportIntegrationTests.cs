using SaBai.API.Sync;
using System.Data.Common;
using System.Text.Json.Nodes;
using Amazon.S3;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;
using SaBai.Import.Importing;
using SaBai.Import.Upstream;
using SaBai.Tests.Support;
using Ids = SaBai.API.Sync.DeterministicIds;

namespace SaBai.Tests.Import;

/// <summary>
/// Runs the import against a fake upstream (tRPC) and a fake image/file host into the real test
/// stack (Postgres, RustFS, Qdrant). The test database is shared and may outlive a test session,
/// so assertions hold whether the fixture rows are new or left by an earlier session.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel(nameof(ImportIntegrationTests))]
public sealed class ImportIntegrationTests(AppFixture fixture)
{
    private static readonly string[] Entities =
    [
        "staff users", "village codes", "patients", "visits", "vitals", "puberty", "eyesight", "consults",
        "diagnoses", "dental", "dental referrals", "referral partners", "referral runs", "referrals", "ingredients", "brands", "stock",
        "broadcasts",
    ];

    [Test]
    public async Task Import_BackfillsDataAndMedia_ThenASecondRunChangesNothing()
    {
        var ct = CancellationToken.None;
        await using var media = await FakeMediaHost.StartAsync();
        var dataset = FakeUpstream.LoadDataset(media.BaseUrl);
        var taken = await AddPatientWhoseNumberIsTakenAsync(dataset);
        await using var upstream = await FakeUpstream.StartAsync(dataset);
        using var host = await BuildServicesAsync();

        var first = await RunAsync(host, upstream, dryRun: false, ct);
        var countsAfterFirst = await CountImportedRowsAsync(host, dataset);

        // Every row is there and nothing failed except the photo upstream no longer has.
        foreach (var entity in Entities)
        {
            await Assert.That(first.Data[entity].Failed).IsEqualTo(0);
        }

        await Assert.That(first.Media.Failures.Select(x => (x.Entity, x.Key)).ToArray()).IsEquivalentTo(new[]
        {
            (MediaImporter.Photos, "patient 710003"),
            (MediaImporter.Faces, "patient 710003"),
        });
        await Assert.That(first.Data["stock"].Fetched).IsEqualTo(5);
        await Assert.That(first.Data["referrals"].Fetched).IsEqualTo(2);
        await Assert.That(first.Data["referral runs"].Fetched).IsEqualTo(2);
        await Assert.That(first.Data["dental"].Fetched).IsEqualTo(1);
        // The mouth photo and the attachment are linked once their files are copied.
        await Assert.That(first.Media[MediaImporter.DentalPhotos].Created + first.Media[MediaImporter.DentalPhotos].Skipped).IsEqualTo(1);
        await Assert.That(first.Media[MediaImporter.DentalAttachments].Created + first.Media[MediaImporter.DentalAttachments].Skipped).IsEqualTo(1);
        // What the tRPC source cannot read is said in every run.
        await Assert.That(first.Data.Notes.Any(x => x.Contains("tRPC source") && x.Contains("child_vitals"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x =>
            x.StartsWith("tRPC source") && x.Contains("ordersRouter.listPending") && x.Contains("only PENDING orders")
            && x.Contains("Approved and cancelled orders") && x.Contains("stock_changes") && x.Contains("--upstream-db"))).IsTrue();

        // Pending orders come from listPending: the one on a visit with a single consult is imported, the one on a
        // visit with no consult is reported on its own (listPending names the visit, never the consult).
        await Assert.That(first.Data["orders"].Fetched).IsEqualTo(2);
        await Assert.That(first.Data["orders"].Created + first.Data["orders"].Skipped).IsEqualTo(1);
        await Assert.That(first.Data.Failures.Select(x => (x.Entity, x.Key)).ToArray()).IsEquivalentTo(new[] { ("orders", "797002") });
        await Assert.That(first.Data.Failures.Single().Reason).Contains("visit 720002 has no consult");
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("order reconciliation:") && x.Contains("checked"))).IsTrue();
        await Assert.That(first.Data.Notes.Any(x => x.StartsWith("RECONCILIATION PROBLEM"))).IsFalse();

        await using (var scope = host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await AssertDataAsync(db, taken);
            await AssertMediaAsync(db, scope.ServiceProvider);
        }

        // The API reads the imported pending order like any other: in the pharmacist queue with the batch to take it from.
        var pharmacist = await fixture.CreateApiClient().LoginAsync(ClinicApi.PharmacistEmail);
        var queued = await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(797001));
        await Assert.That(queued).IsNotNull();
        await Assert.That(queued!.Patient.GetProperty("name").GetString()).IsEqualTo("Sok Dara");
        await Assert.That(queued.Order.GetProperty("quantity").GetInt32()).IsEqualTo(30);
        await Assert.That(queued.Order.GetProperty("medicationName").GetString()).IsEqualTo("Import Paracetamol 500mg");
        await Assert.That(queued.Order.GetProperty("dosageInstructions").GetString()).IsEqualTo("2 tablets three times a day");
        var allocation = queued.Order.GetProperty("allocations").EnumerateArray().Single();
        await Assert.That(ClinicSetup.ReadGuid(allocation, "stockId")).IsEqualTo(Ids.Stock(790202));
        await Assert.That(allocation.GetProperty("quantity").GetInt32()).IsEqualTo(30);
        await Assert.That(await ImportedOrdersApi.FindInQueueAsync(pharmacist, Ids.Order(797002))).IsNull();
        var batch = await ImportedOrdersApi.FindBatchAsync(pharmacist, Ids.Stock(790202));
        await Assert.That((batch!.Value.GetProperty("quantity").GetInt32(), batch.Value.GetProperty("reservedQuantity").GetInt32(), batch.Value.GetProperty("availableQuantity").GetInt32()))
            .IsEqualTo((30, 30, 0));

        // Only GET queries on the allowlist reached upstream, all with the operator's cookie.
        await Assert.That(upstream.Requests.All(x => x.Method == "GET")).IsTrue();
        await Assert.That(upstream.Requests.Select(x => x.Path["/api/trpc/".Length..]).Distinct()
            .All(UpstreamClient.AllowedQueries.Contains)).IsTrue();
        await Assert.That(upstream.Requests.All(x => x.Cookie!.Contains("sb-fake-auth-token"))).IsTrue();
        await Assert.That(media.Requests.All(x => x.Method == "GET" && string.IsNullOrEmpty(x.Cookie))).IsTrue();

        // Second run: same rows, nothing created or changed, no new failures.
        var second = await RunAsync(host, upstream, dryRun: false, ct);
        foreach (var entity in Entities)
        {
            var c = second.Data[entity];
            await Assert.That(c.Created + c.Updated + c.Failed).IsEqualTo(0);
        }

        await Assert.That(second.Data["orders"].Created + second.Data["orders"].Updated).IsEqualTo(0);
        await Assert.That(second.Data["orders"].Failed).IsEqualTo(1);

        await Assert.That(second.Media[MediaImporter.Photos].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.Faces].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.Files].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.DentalPhotos].Created).IsEqualTo(0);
        await Assert.That(second.Media[MediaImporter.DentalAttachments].Created).IsEqualTo(0);
        await Assert.That(second.Media.FailureCount).IsEqualTo(first.Media.FailureCount);
        await Assert.That(await CountImportedRowsAsync(host, dataset)).IsEquivalentTo(countsAfterFirst);
    }

    [Test]
    public async Task DryRun_FetchesAndMapsButWritesNothing()
    {
        var ct = CancellationToken.None;
        await using var media = await FakeMediaHost.StartAsync();
        // Fresh upstream ids so the rows cannot exist from another run.
        var offset = Random.Shared.Next(1_000, 900_000) * 10;
        var dataset = new JsonObject
        {
            ["villageCodesRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset, ["code"] = $"DRY{offset}", ["name"] = "Dry", ["colorHex"] = "#000000",
                ["isVisible"] = true, ["createdAt"] = "2025-01-01T00:00:00Z", ["updatedAt"] = "2025-01-01T00:00:00Z",
            }),
            ["patientsRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset + 1, ["name"] = "Dry Run", ["gender"] = "male", ["dateOfBirth"] = "2000-01-01T00:00:00Z",
                ["hasPoorCard"] = false, ["hasBS2Card"] = false, ["drugAllergy"] = "", ["hasSabaiCard"] = false,
                ["patientImagePublicId"] = "image/upload/v1700000002/p710002", ["rekognitionFaceId"] = null,
                ["patientImageUrl"] = $"{media.BaseUrl.ToString().TrimEnd('/')}/demo/image/upload/v1700000002/p710002",
            }),
            ["visitsRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset + 2, ["date"] = "2025-03-03T00:00:00Z", ["patientId"] = offset + 1, ["villageCodeId"] = offset,
            }),
            ["vitalsRouter.getByVisitId"] = new JsonObject(),
            ["pubertyRouter.getByVitalId"] = new JsonObject(),
            ["eyesightRouter.getByVisitId"] = new JsonObject(),
            ["consultsRouter.getByVisitId"] = new JsonObject { [$"{offset + 2}"] = new JsonArray() },
            ["referralRouter.list"] = new JsonArray(),
            ["medicationActiveIngredientsRouter.list"] = new JsonArray(),
            ["medicationBrandRouter.list"] = new JsonArray(),
            ["medicationStockRouter.list"] = new JsonArray(),
            ["broadcastsRouter.list"] = new JsonArray(),
            ["filesRouter.listByPatientId"] = new JsonObject(),
        };
        await using var upstream = await FakeUpstream.StartAsync(dataset);
        using var host = await BuildServicesAsync();

        var result = await RunAsync(host, upstream, dryRun: true, ct);

        await Assert.That(result.Data["patients"].Created).IsEqualTo(1);
        await Assert.That(result.Data["visits"].Created).IsEqualTo(1);
        // The patient is not in SaBai (nothing was written), so its media is skipped, not failed.
        await Assert.That(result.Media[MediaImporter.Photos].Skipped).IsEqualTo(1);
        await Assert.That(result.Media.FailureCount).IsEqualTo(0);
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await Assert.That(await db.Patients.AnyAsync(x => x.Id == Ids.Patient(offset + 1), ct)).IsFalse();
        await Assert.That(await db.VillageCodes.AnyAsync(x => x.Code == $"DRY{offset}", ct)).IsFalse();
        await Assert.That(await db.Visits.AnyAsync(x => x.Id == Ids.Visit(offset + 2), ct)).IsFalse();
    }

    [Test]
    public async Task SkipFaces_StoresPhotosAndAssumedConsentWithoutReachingQdrant()
    {
        var ct = CancellationToken.None;
        await using var media = await FakeMediaHost.StartAsync();
        // Fresh upstream ids so the rows cannot exist from another run.
        var offset = Random.Shared.Next(1_000, 900_000) * 10;
        var dataset = new JsonObject
        {
            ["villageCodesRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset, ["code"] = $"SKF{offset}", ["name"] = "Skip faces", ["colorHex"] = "#000000",
                ["isVisible"] = true, ["createdAt"] = "2025-01-01T00:00:00Z", ["updatedAt"] = "2025-01-01T00:00:00Z",
            }),
            ["patientsRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset + 1, ["name"] = "Skip Faces", ["gender"] = "male", ["dateOfBirth"] = "2000-01-01T00:00:00Z",
                ["hasPoorCard"] = false, ["hasBS2Card"] = false, ["drugAllergy"] = "", ["hasSabaiCard"] = false,
                ["patientImagePublicId"] = "image/upload/v1700000002/p710002", ["rekognitionFaceId"] = null,
                ["patientImageUrl"] = $"{media.BaseUrl.ToString().TrimEnd('/')}/demo/image/upload/v1700000002/p710002",
            }),
            ["visitsRouter.list"] = new JsonArray(new JsonObject
            {
                ["id"] = offset + 2, ["date"] = "2025-03-03T00:00:00Z", ["patientId"] = offset + 1, ["villageCodeId"] = offset,
            }),
            ["vitalsRouter.getByVisitId"] = new JsonObject(),
            ["pubertyRouter.getByVitalId"] = new JsonObject(),
            ["eyesightRouter.getByVisitId"] = new JsonObject(),
            ["consultsRouter.getByVisitId"] = new JsonObject { [$"{offset + 2}"] = new JsonArray() },
            ["referralRouter.list"] = new JsonArray(),
            ["medicationActiveIngredientsRouter.list"] = new JsonArray(),
            ["medicationBrandRouter.list"] = new JsonArray(),
            ["medicationStockRouter.list"] = new JsonArray(),
            ["broadcastsRouter.list"] = new JsonArray(),
            ["filesRouter.listByPatientId"] = new JsonObject(),
        };
        await using var upstream = await FakeUpstream.StartAsync(dataset);
        // Qdrant as the importer sees it on an isolated network: nothing listens there.
        using var host = await BuildServicesAsync(qdrant: "Endpoint=http://127.0.0.1:9");

        // Upstream never enrolled this patient: without assumed consent nothing is recorded.
        var withoutConsent = await RunAsync(host, upstream, dryRun: false, ct, skipFaces: true);
        await using (var before = host.Services.CreateAsyncScope())
        {
            var consents = before.ServiceProvider.GetRequiredService<AppDbContext>().PatientConsents;
            await Assert.That(await consents.AnyAsync(x => x.Id == Ids.FaceConsent(offset + 1), ct)).IsFalse();
        }

        var result = await RunAsync(host, upstream, dryRun: false, ct, skipFaces: true, consent: AssumedFaceConsent.All);

        await Assert.That(result.Media.FailureCount).IsEqualTo(0);
        await Assert.That(withoutConsent.Media[MediaImporter.Photos].Created).IsEqualTo(1);
        await Assert.That(result.Media[MediaImporter.Faces].Created).IsEqualTo(0);
        await Assert.That(result.Media[MediaImporter.Faces].Skipped).IsEqualTo(1);
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var patient = await db.Patients.SingleAsync(x => x.Id == Ids.Patient(offset + 1), ct);
        // Ready for the server's re-index: photo stored, consent on record, no face yet.
        await Assert.That(patient.PhotoStoredFileName).IsNotNull();
        await Assert.That(patient.LatestFaceId).IsNull();
        await Assert.That(await db.PatientConsents.AnyAsync(x => x.Id == Ids.FaceConsent(offset + 1) && x.Granted, ct)).IsTrue();
    }

    private sealed record Result(ImportReport Data, ImportReport Media);

    private static async Task<Result> RunAsync(IHost host, FakeUpstream upstream, bool dryRun, CancellationToken ct, bool skipFaces = false, AssumedFaceConsent consent = AssumedFaceConsent.UpstreamEnrolled)
    {
        var credential = UpstreamCredential.FromValue(FakeUpstream.Cookie(TimeSpan.FromHours(1)), TimeSpan.FromMinutes(5));
        using var client = new UpstreamClient(upstream.BaseUrl, credential, concurrency: 4);
        using var downloader = new MediaDownloader(upstream.BaseUrl, maxAttempts: 1);
        var data = new ImportReport();
        var snapshot = await UpstreamSnapshot.FetchAsync(client, _ => { }, ct);
        await new DataImporter(host.Services, data, dryRun, _ => { }).RunAsync(snapshot, ct);
        var media = new ImportReport();
        await new MediaImporter(
            host.Services,
            new TrpcUpstreamSource(client, downloader),
            downloader,
            new FixedEmbedder(),
            media,
            new MediaOptions(dryRun, 2, consent, IncludeFiles: true, CloudinaryUrlPrefix: null, SkipFaces: skipFaces),
            _ => { }
        ).RunAsync(ct);
        return new Result(data, media);
    }

    /// <summary>
    /// Registers a patient through the API and adds an upstream patient whose id equals its
    /// number, so the import has to give that one a new number.
    /// </summary>
    private async Task<(int UpstreamId, Guid ExistingPatient)> AddPatientWhoseNumberIsTakenAsync(JsonObject dataset)
    {
        var client = await fixture.CreateApiClient().LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, village);
        using var host = await BuildServicesAsync();
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var number = await db.Patients.Where(x => x.Id == patientId).Select(x => x.Number).SingleAsync();
        dataset["patientsRouter.list"]!.AsArray().Add(new JsonObject
        {
            ["id"] = number, ["name"] = "Number Clash", ["identificationNumber"] = null, ["contactNo"] = null,
            ["gender"] = "male", ["dateOfBirth"] = "1980-02-02T00:00:00Z", ["hasPoorCard"] = false,
            ["hasBS2Card"] = false, ["drugAllergy"] = "", ["hasSabaiCard"] = false,
            ["patientImagePublicId"] = null, ["rekognitionFaceId"] = null, ["patientImageUrl"] = null,
        });
        return (number, patientId);
    }

    private static async Task AssertDataAsync(AppDbContext db, (int UpstreamId, Guid ExistingPatient) taken)
    {
        var importUser = await ImportUserIdAsync(db);
        var dara = await db.Patients.Include(x => x.VillageCode).SingleAsync(x => x.Id == Ids.Patient(710001));
        await Assert.That(dara.Number).IsEqualTo(710001);
        await Assert.That(dara.Name).IsEqualTo("Sok Dara");
        // Latest visit's village (720002 at UPV2), as upstream shows it.
        await Assert.That(dara.VillageCode!.Code).IsEqualTo("UPV2");
        await Assert.That(dara.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T02:00:00Z"));
        await Assert.That(dara.UpdatedByUserId).IsEqualTo(importUser);

        var clash = await db.Patients.SingleAsync(x => x.Id == Ids.Patient(taken.UpstreamId));
        await Assert.That(clash.Number).IsNotEqualTo(taken.UpstreamId);
        await Assert.That(await db.Patients.Where(x => x.Id == taken.ExistingPatient).Select(x => x.Number).SingleAsync())
            .IsEqualTo(taken.UpstreamId);

        var hidden = await db.VillageCodes.SingleAsync(x => x.Id == Ids.VillageCode(71002));
        await Assert.That(hidden.IsVisible).IsFalse();

        // Registration remarks (upstream #522) come from visitsRouter.list, trimmed; null stays empty.
        await Assert.That((await db.Visits.SingleAsync(x => x.Id == Ids.Visit(720001))).RegistrationRemarks).IsEqualTo("Walk-in without a card");
        await Assert.That((await db.Visits.SingleAsync(x => x.Id == Ids.Visit(720002))).RegistrationRemarks).IsEqualTo("Referred by the village chief");
        await Assert.That((await db.Visits.SingleAsync(x => x.Id == Ids.Visit(720003))).RegistrationRemarks).IsNull();

        var vitals = await db.Vitals.Include(x => x.Puberty).SingleAsync(x => x.VisitId == Ids.Visit(720001));
        await Assert.That(vitals.Height).IsEqualTo(120.50m);
        await Assert.That(vitals.Puberty!.PubarcheAge).IsEqualTo(11);
        await Assert.That(await db.Eyesights.AnyAsync(x => x.VisitId == Ids.Visit(720001))).IsTrue();

        var consult = await db.Consults.Include(x => x.Diagnoses).Include(x => x.Doctor).SingleAsync(x => x.Id == Ids.Consult(760001));
        await Assert.That(consult.Diagnoses.Count).IsEqualTo(3);
        // Named after the broadcast sender; cannot sign in.
        await Assert.That(consult.Doctor.Nickname).IsEqualTo("Dr Alice");
        await Assert.That(consult.Doctor.PasswordHash).IsNull();
        await Assert.That(consult.Doctor.LockoutEnd).IsEqualTo(DateTimeOffset.MaxValue);

        var referral = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(780001));
        await Assert.That(referral.ReferralState).IsEqualTo(ReferralState.Seen);
        await Assert.That(referral.ReferralSummary).IsEqualTo("BP follow-up");
        await Assert.That(referral.ReferredToId).IsEqualTo(Ids.ReferralPartner(Guid.Parse("6b1d6f1e-2c3a-4b5d-8e9f-0a1b2c3d4e5f")));
        await Assert.That(referral.ReferralRunId).IsEqualTo(Ids.ReferralRun(791001));
        await Assert.That(referral.ReferralOutcome).IsEqualTo("Seen by cardiologist");
        await Assert.That(referral.ReferralPartyResults).IsEqualTo("Seen by cardiologist");
        await Assert.That(referral.GuardiansContacted).IsEqualTo(GuardiansContacted.NotApplicable);
        await Assert.That(referral.ClassOfService).IsEqualTo(ReferralServiceClass.ChronicManagement);
        await Assert.That(referral.DescriptionOfService).IsEqualTo("BP clinic");
        await Assert.That(referral.PatientSummaryFromScreening).IsEqualTo("BP 150/95");
        await Assert.That(referral.RemarksAtBooth).IsEqualTo("Walked in alone");
        await Assert.That(referral.PresentAtReferralParty).IsTrue();
        await Assert.That(referral.FollowUp).IsTrue();
        await Assert.That(referral.DoctorsUpdated).IsFalse();
        await Assert.That(referral.AmountPaidUsd).IsEqualTo(7.50m);
        await Assert.That(referral.AmountPaidRiels).IsEqualTo(30000);
        await Assert.That(referral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-15T04:05:00Z"));

        // Members become placeholder staff accounts named from usersRouter.list.
        async Task<string> Nickname(Guid? id) => (await db.Users.SingleAsync(x => x.Id == id)).Nickname;
        await Assert.That(await Nickname(referral.MemberInChargeId)).IsEqualTo("PN Booth Lead");
        await Assert.That(await Nickname(referral.MemberOnRunId)).IsEqualTo("PN On Run");
        await Assert.That(await Nickname(referral.MemberWhoPaidId)).IsEqualTo("PN Cashier");
        await Assert.That(await db.Users.AnyAsync(x => x.UserName == "upstream-1f0c6a524e0b4f5c9d612b9a8d1c0006")).IsFalse();

        // A bare referral and the consult's summary (SaBai keeps it on the consult too).
        var bare = await db.Referrals.SingleAsync(x => x.Id == Ids.Referral(780002));
        await Assert.That(bare.ReferralSummary).IsEqualTo("Second summary");
        await Assert.That(bare.ReferralRunId).IsNull();
        await Assert.That(bare.MemberInChargeId).IsNull();
        await Assert.That((await db.Consults.SingleAsync(x => x.Id == Ids.Consult(760003))).ReferralSummary).IsEqualTo("BP follow-up");
        await Assert.That((await db.Consults.SingleAsync(x => x.Id == Ids.Consult(760001))).ReferralSummary).IsNull();

        // Referral runs keep their (past) date and time.
        var closed = await db.ReferralRuns.SingleAsync(x => x.Id == Ids.ReferralRun(791001));
        await Assert.That(closed.Date).IsEqualTo(new DateOnly(2025, 6, 16));
        await Assert.That(closed.Time).IsEqualTo(new TimeOnly(9, 0));
        await Assert.That(closed.IsAcceptingNewReferrals).IsFalse();
        await Assert.That(closed.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T00:00:00Z"));
        await Assert.That((await db.ReferralRuns.SingleAsync(x => x.Id == Ids.ReferralRun(791002))).IsAcceptingNewReferrals).IsTrue();

        var dental = await db.DentalConsults.SingleAsync(x => x.Id == Ids.Dental(792001));
        await Assert.That(dental.VisitId).IsEqualTo(Ids.Visit(720001));
        await Assert.That(dental.Diagnoses).IsEquivalentTo(new[] { "Periodontitis", "Dental caries" });
        // The referral columns are not on the consult: they became an ordinary Dental-kind referral with a derived id.
        var dentalReferral = await db.Referrals.SingleAsync(x => x.DentalConsultId == dental.Id);
        await Assert.That(dentalReferral.Id).IsEqualTo(Ids.DentalReferral(792001));
        await Assert.That(dentalReferral.Kind).IsEqualTo(ReferralKind.Dental);
        await Assert.That(dentalReferral.VisitId).IsEqualTo(Ids.Visit(720001));
        await Assert.That(dentalReferral.ConsultId).IsNull();
        await Assert.That(dentalReferral.ReferredFor).IsEqualTo("Perio");
        await Assert.That(dentalReferral.Priority).IsEqualTo(ReferralPriority.Early);
        await Assert.That(dentalReferral.ReferralNotes).IsEqualTo("scaling needed");
        await Assert.That(dentalReferral.RecommendedFacility).IsEqualTo("Import Dental Clinic");
        await Assert.That(dentalReferral.ReferralState).IsEqualTo(ReferralState.New);
        await Assert.That(dentalReferral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T04:00:00Z"));
        // Upstream referral rows stay Medical, with the visit of their consult.
        await Assert.That(referral.Kind).IsEqualTo(ReferralKind.Medical);
        await Assert.That(referral.VisitId).IsEqualTo(Ids.Visit(720003));
        await Assert.That(referral.DentalConsultId).IsNull();
        await Assert.That(dental.Remarks).IsEqualTo("recall in 6 months");

        var stock = await db.MedicationStocks.Where(x => x.MedicationBrandId == Ids.Brand(790101)).ToListAsync();
        await Assert.That(stock.Select(x => x.Id).Order().ToArray())
            .IsEquivalentTo(new[] { Ids.Stock(790201), Ids.Stock(790202), Ids.Stock(790204), Ids.Stock(790205) }.Order().ToArray());
        await Assert.That(stock.All(x => x.ReservedQuantity >= 0 && x.ReservedQuantity <= x.Quantity)).IsTrue();
        // Held by the imported pending order 797001: all 30 units on hand, all 30 reserved.
        var reserved = stock.Single(x => x.Id == Ids.Stock(790202));
        await Assert.That(reserved.StockStatus).IsEqualTo(StockStatus.Active);
        await Assert.That(reserved.Quantity).IsEqualTo(30);
        await Assert.That(reserved.ReservedQuantity).IsEqualTo(30);
        await Assert.That(reserved.Remarks).IsNull();
        // Reserved for an order that could not be imported (797002): plain stock with the remark, nothing reserved.
        var orphan = stock.Single(x => x.Id == Ids.Stock(790205));
        await Assert.That(orphan.Quantity).IsEqualTo(4);
        await Assert.That(orphan.ReservedQuantity).IsEqualTo(0);
        await Assert.That(orphan.Remarks).IsEqualTo(UpstreamMapper.ReservedRemark);
        await Assert.That(stock.Where(x => x.Id != Ids.Stock(790202)).All(x => x.ReservedQuantity == 0)).IsTrue();

        // The pending order: for the ingredient, on the one consult of its visit, taking exactly the batch upstream reserved.
        var order = await db.Orders.Include(x => x.Allocations).SingleAsync(x => x.Id == Ids.Order(797001));
        await Assert.That(order.Status).IsEqualTo(OrderStatus.Pending);
        await Assert.That(order.ConsultId).IsEqualTo(Ids.Consult(760001));
        await Assert.That(order.MedicationActiveIngredientId).IsEqualTo(Ids.Ingredient(790001));
        await Assert.That(order.Quantity).IsEqualTo(30);
        await Assert.That(order.DosageInstructions).IsEqualTo("2 tablets three times a day");
        // Upstream has no order time: the consult's date stands in for it.
        await Assert.That(order.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T03:30:00Z"));
        await Assert.That(order.DispensedAt).IsNull();
        await Assert.That(order.Allocations.Select(x => (x.StockId, x.Quantity)).ToArray())
            .IsEquivalentTo(new[] { (Ids.Stock(790202), 30) });
        await Assert.That(await db.Orders.AnyAsync(x => x.Id == Ids.Order(797002))).IsFalse();
        // Same creation log rows the API writes, by the import account.
        await Assert.That(await db.StockChanges.CountAsync(x => x.StockId == Ids.Stock(790201) && x.UserId == importUser))
            .IsGreaterThanOrEqualTo(3);

        // Rows written by the import are in the audit log, attributed to the import account.
        await Assert.That(await db.AuditLogs.AnyAsync(x =>
            x.EntityType == nameof(Patient) && x.EntityId == Ids.Patient(710001).ToString() && x.UserName == ImportActor.UserName
        )).IsTrue();
    }

    private static async Task AssertMediaAsync(AppDbContext db, IServiceProvider services)
    {
        var importUser = await ImportUserIdAsync(db);
        var dara = await db.Patients.SingleAsync(x => x.Id == Ids.Patient(710001));
        var vuthy = await db.Patients.SingleAsync(x => x.Id == Ids.Patient(710002));
        await Assert.That(dara.PhotoStoredFileName).IsEqualTo($"patients/{dara.Id}/{Ids.PatientPhoto(710001):N}.png");
        await Assert.That(vuthy.PhotoStoredFileName).IsEqualTo($"patients/{vuthy.Id}/{Ids.PatientPhoto(710002):N}.jpg");

        var s3 = services.GetRequiredService<IAmazonS3>();
        var bucket = services.GetRequiredService<RustFsSettings>().Bucket;
        var photo = await s3.GetObjectMetadataAsync(bucket, dara.PhotoStoredFileName);
        await Assert.That(photo.Headers.ContentType).IsEqualTo("image/png");

        // Upstream had enrolled Dara's face: consent recorded (labelled) and face enrolled in Qdrant.
        // Vuthy had no upstream face and no consent here: photo only.
        await Assert.That(dara.LatestFaceId).IsNotNull();
        await Assert.That(await db.PatientConsents.AnyAsync(x =>
            x.Id == Ids.FaceConsent(710001) && x.RecordedByUserId == importUser && x.Granted)).IsTrue();
        var faces = await services.GetRequiredService<FaceStore>().ListAsync($"patient:{dara.Id}", CancellationToken.None);
        await Assert.That(faces.Select(x => x.FaceId.ToString())).Contains(dara.LatestFaceId!);
        await Assert.That(vuthy.LatestFaceId).IsNull();

        var file = await db.Files.SingleAsync(x => x.Id == Ids.File(790401));
        await Assert.That(file.PatientId).IsEqualTo(dara.Id);
        await Assert.That(file.FileName).IsEqualTo("referral.pdf");
        await Assert.That(file.StoredFileName).IsEqualTo($"{file.Id:N}.pdf");
        await Assert.That(file.SizeBytes).IsEqualTo(SampleFiles.Pdf.Length);
        await s3.GetObjectMetadataAsync(bucket, file.StoredFileName);

        // The dental mouth photo is the copied file, and the visit's attachment is linked to its copy.
        var dental = await db.DentalConsults.Include(x => x.Attachments).SingleAsync(x => x.Id == Ids.Dental(792001));
        await Assert.That(dental.ImageFileId).IsEqualTo(Ids.File(790401));
        var attachment = dental.Attachments.Single();
        await Assert.That(attachment.FileId).IsEqualTo(Ids.File(790402));
        await Assert.That(attachment.Id).IsEqualTo(Ids.DentalAttachment(720001, 790402));
        await Assert.That(attachment.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T05:30:00Z"));
        await Assert.That((await db.Files.SingleAsync(x => x.Id == Ids.File(790402))).FileName).IsEqualTo("xray.pdf");
    }

    private static Task<Guid> ImportUserIdAsync(AppDbContext db) =>
        db.Users.Where(x => x.NormalizedUserName == "UPSTREAM-IMPORT").Select(x => x.Id).SingleAsync();

    private static async Task<Dictionary<string, int>> CountImportedRowsAsync(IHost host, JsonObject dataset)
    {
        await using var scope = host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var patientIds = dataset["patientsRouter.list"]!.AsArray().Select(x => Ids.Patient((int)x!["id"]!)).ToList();
        var visitIds = new[] { 720001, 720002, 720003 }.Select(Ids.Visit).ToList();
        return new Dictionary<string, int>
        {
            ["patients"] = await db.Patients.CountAsync(x => patientIds.Contains(x.Id)),
            ["visits"] = await db.Visits.CountAsync(x => visitIds.Contains(x.Id)),
            ["vitals"] = await db.Vitals.CountAsync(x => visitIds.Contains(x.VisitId)),
            ["eyesight"] = await db.Eyesights.CountAsync(x => visitIds.Contains(x.VisitId)),
            ["consults"] = await db.Consults.CountAsync(x => visitIds.Contains(x.VisitId)),
            ["diagnoses"] = await db.Diagnoses.CountAsync(x => visitIds.Contains(x.Consult.VisitId)),
            ["referrals"] = await db.Referrals.CountAsync(x => visitIds.Contains(x.VisitId)),
            ["referral runs"] = await db.ReferralRuns.CountAsync(x => x.Id == Ids.ReferralRun(791001) || x.Id == Ids.ReferralRun(791002)),
            ["dental"] = await db.DentalConsults.CountAsync(x => visitIds.Contains(x.VisitId)),
            ["dental attachments"] = await db.DentalAttachments.CountAsync(x => visitIds.Contains(x.DentalConsult.VisitId)),
            ["stock"] = await db.MedicationStocks.CountAsync(x => x.MedicationBrandId == Ids.Brand(790101)),
            ["stock changes"] = await db.StockChanges.CountAsync(x => x.Stock.MedicationBrandId == Ids.Brand(790101)),
            ["orders"] = await db.Orders.CountAsync(x => x.Consult.VisitId == Ids.Visit(720001) || x.Consult.VisitId == Ids.Visit(720003)),
            ["allocations"] = await db.OrderAllocations.CountAsync(x => x.Stock.MedicationBrandId == Ids.Brand(790101)),
            ["reserved units"] = await db.MedicationStocks.Where(x => x.MedicationBrandId == Ids.Brand(790101)).SumAsync(x => x.ReservedQuantity),
            ["on hand units"] = await db.MedicationStocks.Where(x => x.MedicationBrandId == Ids.Brand(790101)).SumAsync(x => x.Quantity),
            ["consents"] = await db.PatientConsents.CountAsync(x => patientIds.Contains(x.PatientId)),
            ["files"] = await db.Files.CountAsync(x => patientIds.Contains(x.PatientId!.Value)),
            ["staff"] = await db.Users.CountAsync(x => x.UserName!.StartsWith("upstream-")),
            ["audit"] = await db.AuditLogs.CountAsync(x => x.UserName == ImportActor.UserName),
        };
    }

    private async Task<IHost> BuildServicesAsync(string? qdrant = null)
    {
        var fs = fixture.App.GetEndpoint("fs", "s3");
        return ImportServices.Build(
            [],
            new Dictionary<string, string?>
            {
                ["ConnectionStrings:sabai"] = await fixture.App.GetConnectionStringAsync("sabai"),
                ["ConnectionStrings:qdrant"] = qdrant ?? await fixture.App.GetConnectionStringAsync("qdrant"),
                ["ConnectionStrings:fs-sabai"] = $"Endpoint={fs};AccessKey=rustfsadmin;SecretKey=rustfsadmin;Bucket=sabai",
            }
        );
    }

    /// <summary>
    /// Stands in for the ONNX face model, which finds no face in the generated test images: a
    /// fixed 512-d embedding (the size of the bundled recognition model), stored in the real Qdrant.
    /// </summary>
    private sealed class FixedEmbedder : IFaceEmbedder
    {
        public Task<float[]?> EmbedLargestFaceAsync(RgbImage image, CancellationToken ct)
        {
            var embedding = new float[512];
            for (var i = 0; i < embedding.Length; i++)
            {
                embedding[i] = (float)Math.Sin(i + image.Width);
            }

            return Task.FromResult<float[]?>(embedding);
        }
    }
}
