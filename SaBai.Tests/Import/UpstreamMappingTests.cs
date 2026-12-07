using SaBai.API.Sync;
using System.Text.Json;
using System.Text.Json.Nodes;
using SaBai.API.Domain;
using SaBai.Import.Importing;
using SaBai.Import.Upstream;

namespace SaBai.Tests.Import;

/// <summary>Upstream rows (from recorded-shape fixtures) map onto the SaBai model.</summary>
public sealed class UpstreamMappingTests
{
    private static readonly JsonObject Dataset = FakeUpstream.LoadDataset(new Uri("https://images.example.org"));

    private static T Rows<T>(string procedure) => Dataset[procedure].Deserialize<T>(UpstreamClient.Json)!;

    [Test]
    public async Task RecordedPatientsResponse_UnwrapsSuperjsonAndMaps()
    {
        var body = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", "patients-list.response.json"));
        var up = UpstreamClient.Unwrap("patientsRouter.list", HttpStatusCode.OK, body)
            .Deserialize<List<UpPatient>>(UpstreamClient.Json)!
            .Single();
        var village = Guid.CreateVersion7();
        var patient = new Patient { Name = "", DrugAllergy = "" };

        UpstreamMapper.Apply(up, patient, village, new DateTimeOffset(2025, 1, 1, 0, 0, 0, TimeSpan.Zero));

        await Assert.That(patient.Name).IsEqualTo("Sok Dara");
        await Assert.That(patient.IdentificationNumber).IsEqualTo("ID-42");
        await Assert.That(patient.ContactNo).IsNull();
        await Assert.That(patient.Gender).IsEqualTo(Gender.Female);
        await Assert.That(patient.DateOfBirth).IsEqualTo(new DateTimeOffset(2014, 5, 6, 0, 0, 0, TimeSpan.Zero));
        await Assert.That(patient.DrugAllergy).IsEqualTo("Penicillin");
        await Assert.That(patient.HasPoorCard).IsTrue();
        await Assert.That(patient.HasSabaiCard).IsTrue();
        await Assert.That(patient.VillageCodeId).IsEqualTo(village);
        // Photo and face are the media phase's job.
        await Assert.That(patient.PhotoStoredFileName).IsNull();
        await Assert.That(patient.LatestFaceId).IsNull();
        await Assert.That(up.PatientImageUrl).IsEqualTo("https://res.cloudinary.com/demo/image/upload/v1700000001/abc");
    }

    [Test]
    public async Task Vitals_ParseNumericStringsAndLinkToTheVisit()
    {
        var up = Rows<Dictionary<string, UpVitals?>>("vitalsRouter.getByVisitId")["720001"]!;
        var visitDate = DateTimeOffset.Parse("2025-06-01T02:00:00Z");
        var vitals = new global::SaBai.API.Domain.Vitals();

        UpstreamMapper.Apply(up, vitals, visitDate);

        await Assert.That(vitals.VisitId).IsEqualTo(DeterministicIds.Visit(720001));
        await Assert.That(vitals.Height).IsEqualTo(120.50m);
        await Assert.That(vitals.Weight).IsEqualTo(23.40m);
        await Assert.That(vitals.BloodGlucoseNonFasting).IsNull();
        await Assert.That(vitals.Systolic).IsEqualTo(110);
        await Assert.That(vitals.RecordedAt).IsEqualTo(visitDate);
        Assert.Throws<MappingException>(() => UpstreamMapper.Decimal("12,5kg", "weight"));
    }

    [Test]
    public async Task Consults_KeepDoctorAsPlaceholderAndMapDiagnosisCategories()
    {
        var up = Rows<Dictionary<string, List<UpConsult>>>("consultsRouter.getByVisitId")["720001"].Single();
        var consult = new Consult();
        var doctor = Guid.CreateVersion7();
        UpstreamMapper.Apply(up, consult, doctor);

        var mapped = up.Diagnoses!.Select(d =>
        {
            var diagnosis = new Diagnosis { Details = "" };
            UpstreamMapper.Apply(d, diagnosis);
            return diagnosis;
        }).ToList();

        await Assert.That(consult.DoctorId).IsEqualTo(doctor);
        await Assert.That(consult.VisitId).IsEqualTo(DeterministicIds.Visit(720001));
        await Assert.That(mapped[0].Category).IsEqualTo(DiagnosisCategory.Respiratory);
        // Unknown text is kept: category Others, original text in the details.
        await Assert.That(mapped[1].Category).IsEqualTo(DiagnosisCategory.Others);
        await Assert.That(mapped[1].Details).IsEqualTo("Rash (category: Skin stuff)");
        await Assert.That(mapped[2].Category).IsEqualTo(DiagnosisCategory.EarNoseThroat);
    }

    [Test]
    public async Task Referrals_MapEveryFieldIncludingBoothPartyMoneyAndLinks()
    {
        var up = Rows<List<UpReferral>>("referralRouter.list").First(x => x.Id == 780001);
        var referral = new Referral { ReferredFor = "" };
        var partner = Guid.CreateVersion7();
        var run = Guid.CreateVersion7();
        var inCharge = Guid.CreateVersion7();
        var onRun = Guid.CreateVersion7();
        var paid = Guid.CreateVersion7();

        UpstreamMapper.Apply(up, referral, new UpstreamMapper.ReferralLinks(partner, run, inCharge, onRun, paid));

        await Assert.That(referral.ReferralState).IsEqualTo(ReferralState.Seen);
        await Assert.That(referral.ConsultId).IsEqualTo(DeterministicIds.Consult(760003));
        await Assert.That(referral.ReferredFor).IsEqualTo("Chronic");
        // Trimmed, as the API stores it.
        await Assert.That(referral.ReferralSummary).IsEqualTo("BP follow-up");
        await Assert.That(referral.ReferralNotes).IsEqualTo("Needs BP follow-up");
        await Assert.That(referral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-15T04:05:00Z"));
        // Booth section
        await Assert.That(referral.ReferredToId).IsEqualTo(partner);
        await Assert.That(referral.MemberInChargeId).IsEqualTo(inCharge);
        await Assert.That(referral.GuardiansContacted).IsEqualTo(GuardiansContacted.NotApplicable);
        await Assert.That(referral.ClassOfService).IsEqualTo(ReferralServiceClass.ChronicManagement);
        await Assert.That(referral.DescriptionOfService).IsEqualTo("BP clinic");
        await Assert.That(referral.PatientSummaryFromScreening).IsEqualTo("BP 150/95");
        await Assert.That(referral.RemarksAtBooth).IsEqualTo("Walked in alone");
        await Assert.That(referral.ReferralRunId).IsEqualTo(run);
        // Party section: upstream's one outcome column fills both SaBai fields.
        await Assert.That(referral.MemberOnRunId).IsEqualTo(onRun);
        await Assert.That(referral.PresentAtReferralParty).IsTrue();
        await Assert.That(referral.FollowUp).IsTrue();
        await Assert.That(referral.DoctorsUpdated).IsFalse();
        await Assert.That(referral.ReferralOutcome).IsEqualTo("Seen by cardiologist");
        await Assert.That(referral.ReferralPartyResults).IsEqualTo("Seen by cardiologist");
        // Money section
        await Assert.That(referral.AmountPaidUsd).IsEqualTo(7.50m);
        await Assert.That(referral.AmountPaidRiels).IsEqualTo(30000);
        await Assert.That(referral.MemberWhoPaidId).IsEqualTo(paid);

        var bare = Rows<List<UpReferral>>("referralRouter.list").First(x => x.Id == 780002);
        var empty = new Referral { ReferredFor = "" };
        UpstreamMapper.Apply(bare, empty);
        await Assert.That(empty.ReferralState).IsEqualTo(ReferralState.New);
        await Assert.That(empty.GuardiansContacted).IsNull();
        await Assert.That(empty.AmountPaidUsd).IsNull();
        await Assert.That(empty.ReferralOutcome).IsNull();
        await Assert.That(empty.ReferralPartyResults).IsNull();
        await Assert.That(empty.PresentAtReferralParty).IsFalse();
        Assert.Throws<MappingException>(() =>
            UpstreamMapper.Apply(up with { GuardiansContacted = "Maybe" }, new Referral { ReferredFor = "" }));
        Assert.Throws<MappingException>(() =>
            UpstreamMapper.Apply(up with { ClassOfService = "Surgery" }, new Referral { ReferredFor = "" }));
        Assert.Throws<MappingException>(() =>
            UpstreamMapper.Apply(up with { AmountPaidUsd = "ten" }, new Referral { ReferredFor = "" }));
    }

    [Test]
    [Arguments("New", ReferralState.New)]
    [Arguments("Seen", ReferralState.Seen)]
    [Arguments("Completed", ReferralState.Completed)]
    // Upstream's earlier states (dropped by its migration 0034, still returned by older deployments).
    [Arguments("Outgoing", ReferralState.Outgoing)]
    [Arguments("CompletedSuccess", ReferralState.CompletedSuccess)]
    [Arguments("CompletedFailure", ReferralState.CompletedFailure)]
    [Arguments("None", ReferralState.None)]
    public async Task ReferralStates_EveryUpstreamValueMapsToTheStateOfTheSameName(string upstream, ReferralState expected)
    {
        await Assert.That(UpstreamMapper.MapReferralState(upstream)).IsEqualTo(expected);
        await Assert.That(expected.ToString()).IsEqualTo(upstream);

        var referral = new Referral { ReferredFor = "" };
        UpstreamMapper.Apply(Rows<List<UpReferral>>("referralRouter.list").First() with { ReferralState = upstream }, referral);
        await Assert.That(referral.ReferralState).IsEqualTo(expected);
    }

    [Test]
    public async Task ReferralStates_CoverEverySaBaiStateAndRejectUnknownOnes()
    {
        // No SaBai state is unreachable and no upstream value is dropped: each state's name maps back to itself.
        foreach (var state in Enum.GetValues<ReferralState>())
        {
            await Assert.That(UpstreamMapper.MapReferralState(state.ToString())).IsEqualTo(state);
        }

        Assert.Throws<MappingException>(() => UpstreamMapper.MapReferralState("Lost"));
        Assert.Throws<MappingException>(() => UpstreamMapper.MapReferralState("new"));
        Assert.Throws<MappingException>(() => UpstreamMapper.MapReferralState("3"));
        Assert.Throws<MappingException>(() => UpstreamMapper.MapReferralState(null));
    }

    [Test]
    public async Task ReferralSummary_IsTrimmedAndTheConsultTakesTheFirstReferralsSummary()
    {
        var referrals = Rows<List<UpReferral>>("referralRouter.list");
        var template = referrals[0];

        await Assert.That(UpstreamMapper.Summary("  hello ")).IsEqualTo("hello");
        await Assert.That(UpstreamMapper.Summary("   ")).IsNull();
        await Assert.That(UpstreamMapper.Summary(null)).IsNull();
        Assert.Throws<MappingException>(() => UpstreamMapper.Summary(new string('x', 256)));
        await Assert.That(UpstreamMapper.Summary(new string('x', 255))!.Length).IsEqualTo(255);

        // Lowest referral id with a summary; blank ones are skipped; none at all is null.
        await Assert.That(UpstreamMapper.ConsultSummary(referrals)).IsEqualTo("BP follow-up");
        await Assert.That(UpstreamMapper.ConsultSummary([template with { Id = 5, ReferralSummary = " " }, template with { Id = 9, ReferralSummary = "later" }]))
            .IsEqualTo("later");
        await Assert.That(UpstreamMapper.ConsultSummary([template with { ReferralSummary = null }])).IsNull();

        var up = Rows<Dictionary<string, List<UpConsult>>>("consultsRouter.getByVisitId")["720003"].Single();
        var consult = new Consult();
        UpstreamMapper.Apply(up, consult, Guid.CreateVersion7(), UpstreamMapper.ConsultSummary(referrals.Where(x => x.ConsultId == up.Id)));
        await Assert.That(consult.ReferralSummary).IsEqualTo("BP follow-up");
    }

    [Test]
    public async Task ReferralRuns_MapDateTimeAndStateAndAllowPastDates()
    {
        var runs = Rows<List<UpReferralRun>>("referralRunsRouter.list");
        var run = new ReferralRun();

        UpstreamMapper.Apply(runs[0], run);

        // 2025-06-16 is long past: the API would refuse it, the import keeps it.
        await Assert.That(run.Date).IsEqualTo(new DateOnly(2025, 6, 16));
        await Assert.That(run.Time).IsEqualTo(new TimeOnly(9, 0));
        await Assert.That(run.IsAcceptingNewReferrals).IsFalse();
        await Assert.That(run.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T00:00:00Z"));
        await Assert.That(DeterministicIds.ReferralRun(791001)).IsNotEqualTo(DeterministicIds.ReferralRun(791002));
        await Assert.That(DeterministicIds.ReferralRun(791001).Version).IsEqualTo(7);
        Assert.Throws<MappingException>(() => UpstreamMapper.Apply(runs[0] with { Date = "16/06/2025" }, new ReferralRun()));
        Assert.Throws<MappingException>(() => UpstreamMapper.Apply(runs[0] with { Time = "nine" }, new ReferralRun()));
    }

    [Test]
    public async Task Dental_MapsReferralFieldsAndReadsTrpcDiagnosisObjects()
    {
        var up = Rows<Dictionary<string, UpDental?>>("dentalRouter.getByVisitId")["720001"]!;
        var dental = new DentalConsult();

        UpstreamMapper.Apply(up, dental, null);

        // tRPC returns { id, dentalId, description } objects; the descriptions are what is kept, in order.
        await Assert.That(up.Diagnoses).IsEquivalentTo(new[] { "Periodontitis", "Dental caries" });
        await Assert.That(dental.Diagnoses).IsEquivalentTo(new[] { "Periodontitis", "Dental caries" });
        await Assert.That(dental.ReferredFor).IsEqualTo(DentalReferralType.Perio);
        await Assert.That(dental.ReferralPriority).IsEqualTo(DentalReferralPriority.Early);
        await Assert.That(dental.ReferralNotes).IsEqualTo("scaling needed");
        await Assert.That(dental.RecommendedFacility).IsEqualTo("Import Dental Clinic");
        await Assert.That(dental.ChiefComplaint).IsEqualTo("toothache");
        await Assert.That(dental.FluorideDone).IsEqualTo(true);
        await Assert.That(dental.FluorideOperator).IsEqualTo("Dr Alice");
        await Assert.That(dental.SdfDone).IsEqualTo(false);
        await Assert.That(dental.ScalingDone).IsNull();
        await Assert.That(dental.RecordedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T04:00:00Z"));
        // The mouth photo is a file link the media phase sets once the file is copied.
        await Assert.That(up.MouthPhotoFileId).IsEqualTo(790401);
        await Assert.That(dental.ImageFileId).IsNull();

        foreach (var (label, expected) in new[]
        {
            ("restorative", DentalReferralType.Restorative), ("extraction", DentalReferralType.Extraction),
            ("perio", DentalReferralType.Perio), ("other", DentalReferralType.Other), ("not referred", DentalReferralType.NotReferred),
        })
        {
            var mapped = new DentalConsult();
            UpstreamMapper.Apply(up with { ReferredFor = label }, mapped, null);
            await Assert.That(mapped.ReferredFor).IsEqualTo(expected);
        }

        Assert.Throws<MappingException>(() => UpstreamMapper.Apply(up with { ReferredFor = "surgery" }, new DentalConsult(), null));
        Assert.Throws<MappingException>(() => UpstreamMapper.Apply(up with { ReferralPriority = "asap" }, new DentalConsult(), null));
    }

    [Test]
    public async Task Stock_StatusesMapOntoTheReservationModel()
    {
        var stock = Rows<List<UpStock>>("medicationStockRouter.list").ToDictionary(x => x.Id);

        var active = UpstreamMapper.MapStock(stock[790201]);
        var reserved = UpstreamMapper.MapStock(stock[790202]);
        var dispensed = UpstreamMapper.MapStock(stock[790203]);
        var discarded = UpstreamMapper.MapStock(stock[790204]);

        await Assert.That(active).IsEqualTo((StockStatus.Active, (string?)null, (string?)null));
        // Reserved for an order we cannot read: on hand, so active, and labelled.
        await Assert.That(reserved.Status).IsEqualTo(StockStatus.Active);
        await Assert.That(reserved.Remarks).IsEqualTo(UpstreamMapper.ReservedRemark);
        await Assert.That(reserved.SkipReason).IsNull();
        // Dispensed units have left the shelf: not imported.
        await Assert.That(dispensed.SkipReason).IsNotNull();
        await Assert.That(discarded).IsEqualTo((StockStatus.Discarded, (string?)"Expired", (string?)null));
        Assert.Throws<MappingException>(() => UpstreamMapper.MapStock(stock[790201] with { StockStatus = "lost" }));
    }

    [Test]
    public async Task Broadcasts_UseSenderNameAndSeverity()
    {
        var up = Rows<List<UpBroadcast>>("broadcastsRouter.list").Single();
        var broadcast = new Broadcast { Title = "", Body = "" };
        UpstreamMapper.Apply(up, broadcast, up.SenderName);

        await Assert.That(broadcast.Severity).IsEqualTo(BroadcastSeverity.Warning);
        await Assert.That(broadcast.CreatedBy).IsEqualTo("Dr Alice");
        await Assert.That(broadcast.PublishedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T01:00:01Z"));
    }

    [Test]
    public async Task Gender_RejectsUnknownValues()
    {
        await Assert.That(UpstreamMapper.ParseGender("male")).IsEqualTo(Gender.Male);
        Assert.Throws<MappingException>(() => UpstreamMapper.ParseGender("x"));
    }

    [Test]
    public async Task DeterministicIds_AreStableVersion7AndOrderedLikeUpstream()
    {
        var a = DeterministicIds.Patient(42);

        await Assert.That(DeterministicIds.Patient(42)).IsEqualTo(a);
        await Assert.That(DeterministicIds.Visit(42)).IsNotEqualTo(a);
        await Assert.That(a.Version).IsEqualTo(7);
        // Pinned: changing the scheme would orphan every imported row.
        await Assert.That(a.ToString()).IsEqualTo(PinnedPatient42);
        // SaBai lists order by id as creation order: imported rows keep upstream's order and
        // sort before anything created in SaBai.
        await Assert.That(string.CompareOrdinal(DeterministicIds.Broadcast(7).ToString(), DeterministicIds.Broadcast(8).ToString()))
            .IsLessThan(0);
        await Assert.That(DeterministicIds.Broadcast(int.MaxValue).CompareTo(Guid.CreateVersion7())).IsLessThan(0);
        await Assert.That(string.CompareOrdinal(DeterministicIds.Broadcast(int.MaxValue).ToString(), Guid.CreateVersion7().ToString()))
            .IsLessThan(0);
    }

    // Epoch 2020-01-01T00:00:00Z + 42 ms, then SHA-256("patients:42") bits (computed independently).
    private const string PinnedPatient42 = "016f5e66-e82a-7dbe-85d8-dedc19aab741";
}
