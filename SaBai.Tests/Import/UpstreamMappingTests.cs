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
    [Arguments("")]
    [Arguments("   ")]
    [Arguments(null)]
    public async Task Diagnosis_WithBlankDetails_IsImportedAsNil(string? details)
    {
        var diagnosis = new Diagnosis { Details = "" };

        UpstreamMapper.Apply(new UpDiagnosis(1, details!, "Cardiovascular", 2), diagnosis);

        await Assert.That(diagnosis.Details).IsEqualTo("NIL");
        await Assert.That(diagnosis.Category).IsEqualTo(DiagnosisCategory.Cardiovascular);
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

        var visit = Guid.CreateVersion7();
        UpstreamMapper.Apply(up, referral, new UpstreamMapper.ReferralLinks(partner, run, inCharge, onRun, paid, visit));
        await Assert.That(referral.Kind).IsEqualTo(ReferralKind.Medical);
        await Assert.That(referral.VisitId).IsEqualTo(visit);
        await Assert.That(referral.ConsultId).IsEqualTo(DeterministicIds.Consult(760003));
        await Assert.That(referral.DentalConsultId).IsNull();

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
    public async Task DentalReferralRowMadeByUpstreamsTrigger_TakesItsReasonFromTheDentalRow_AndDropsTheMadeUpSummary()
    {
        // Upstream migration 0046: the trigger writes referred_for "Dental" and summary "<reason> · <priority>".
        var up = Rows<Dictionary<string, UpDental?>>("dentalRouter.getByVisitId")["720001"]! with
        {
            ReferredFor = "extraction",
            ReferralPriority = "urgent",
            ReferralNotes = "upper left molar",
        };
        var referral = new Referral { ReferredFor = "Dental", ReferralSummary = "extraction · urgent" };
        var edited = new Referral { ReferredFor = "Dental", ReferralSummary = "Seen by Dr Tan", ReferralNotes = "call first" };

        UpstreamMapper.ApplyDentalReferralExtras(up, referral);
        UpstreamMapper.ApplyDentalReferralExtras(up, edited);

        await Assert.That(referral.ReferredFor).IsEqualTo(DentalReferralReason.FromUpstream("extraction"));
        await Assert.That(referral.ReferralSummary).IsNull();
        await Assert.That(referral.ReferralNotes).IsEqualTo("upper left molar");
        await Assert.That(referral.Priority).IsEqualTo(ReferralPriority.Urgent);
        // A summary staff wrote, and notes on the referral itself, are kept.
        await Assert.That(edited.ReferralSummary).IsEqualTo("Seen by Dr Tan");
        await Assert.That(edited.ReferralNotes).IsEqualTo("call first");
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
        await Assert.That(dental.ChiefComplaint).IsEqualTo("toothache");
        // A pre-0045 upstream ("3+ times") lands on the daily option upstream's migration moved it to.
        await Assert.That(dental.BrushingFrequency).IsEqualTo(BrushingFrequency.MoreThanTwiceADay);
        var twice = new DentalConsult();
        UpstreamMapper.Apply(up with { BrushingFrequency = "twice" }, twice, null);
        await Assert.That(twice.BrushingFrequency).IsEqualTo(BrushingFrequency.TwiceADay);
        // SaBai writes its twice a day upstream as "once a day"; importing that back keeps twice a day.
        UpstreamMapper.Apply(up with { BrushingFrequency = "once a day" }, twice, null);
        await Assert.That(twice.BrushingFrequency).IsEqualTo(BrushingFrequency.TwiceADay);
        UpstreamMapper.Apply(up with { BrushingFrequency = "never" }, twice, null);
        await Assert.That(twice.BrushingFrequency).IsEqualTo(BrushingFrequency.Never);
        await Assert.That(dental.FluorideDone).IsEqualTo(true);
        await Assert.That(dental.FluorideOperator).IsEqualTo("Dr Alice");
        await Assert.That(dental.SdfDone).IsEqualTo(false);
        await Assert.That(dental.ScalingDone).IsNull();
        await Assert.That(dental.RecordedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T04:00:00Z"));
        // The mouth photo is a file link the media phase sets once the file is copied.
        await Assert.That(up.MouthPhotoFileId).IsEqualTo(790401);
        await Assert.That(dental.ImageFileId).IsNull();

        // The referral columns are not part of the consult: they become a Dental-kind referral.
        await Assert.That(UpstreamMapper.HasDentalReferral(up)).IsTrue();
        var referral = new Referral { ReferredFor = "" };
        UpstreamMapper.ApplyDentalReferral(up, referral, null);
        await Assert.That(referral.Kind).IsEqualTo(ReferralKind.Dental);
        await Assert.That(referral.VisitId).IsEqualTo(DeterministicIds.Visit(720001));
        await Assert.That(referral.DentalConsultId).IsEqualTo(DeterministicIds.Dental(792001));
        await Assert.That(referral.ConsultId).IsNull();
        await Assert.That(referral.ReferredFor).IsEqualTo("Perio");
        await Assert.That(referral.Priority).IsEqualTo(ReferralPriority.Early);
        await Assert.That(referral.ReferralNotes).IsEqualTo("scaling needed");
        await Assert.That(referral.RecommendedFacility).IsEqualTo("Import Dental Clinic");
        await Assert.That(referral.CreatedAt).IsEqualTo(DateTimeOffset.Parse("2025-06-01T04:00:00Z"));
        await Assert.That(DeterministicIds.DentalReferral(792001)).IsNotEqualTo(DeterministicIds.Referral(792001));

        foreach (var (label, expected) in new[]
        {
            ("restorative", "Restorative"), ("extraction", "Extraction"), ("perio", "Perio"), ("other", "Other"),
            ("not referred", "Not referred"),
        })
        {
            var mapped = new Referral { ReferredFor = "" };
            UpstreamMapper.ApplyDentalReferral(up with { ReferredFor = label }, mapped, null);
            await Assert.That(mapped.ReferredFor).IsEqualTo(expected);
        }

        // Only a reason other than 'not referred', notes or a facility make a referral; a priority alone does not.
        var bare = up with { ReferredFor = null, ReferralPriority = "routine", ReferralNotes = null, RecommendedFacility = null };
        await Assert.That(UpstreamMapper.HasDentalReferral(bare)).IsFalse();
        await Assert.That(UpstreamMapper.HasDentalReferral(bare with { ReferredFor = "not referred" })).IsFalse();
        await Assert.That(UpstreamMapper.HasDentalReferral(bare with { ReferredFor = "other" })).IsTrue();
        await Assert.That(UpstreamMapper.HasDentalReferral(bare with { ReferralNotes = " call them " })).IsTrue();
        await Assert.That(UpstreamMapper.HasDentalReferral(bare with { RecommendedFacility = "Clinic" })).IsTrue();
        // Without a reason the referral says so; the sync writer turns that text back into an empty reason.
        var noReason = new Referral { ReferredFor = "" };
        UpstreamMapper.ApplyDentalReferral(bare with { RecommendedFacility = "Clinic" }, noReason, DateTimeOffset.Parse("2025-06-02T00:00:00Z"));
        await Assert.That(noReason.ReferredFor).IsEqualTo(DentalReferralReason.NoReason);
        await Assert.That(noReason.CreatedAt).IsEqualTo(up.CreatedAt);

        Assert.Throws<MappingException>(() => UpstreamMapper.ApplyDentalReferral(up with { ReferredFor = "surgery" }, new Referral { ReferredFor = "" }, null));
        Assert.Throws<MappingException>(() => UpstreamMapper.ApplyDentalReferral(up with { ReferralPriority = "asap" }, new Referral { ReferredFor = "" }, null));
        // A dental row maps without any referral column: they are no longer part of the consult.
        UpstreamMapper.Apply(up with { ReferredFor = "surgery", ReferralPriority = "asap" }, new DentalConsult(), null);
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
    public async Task Stock_RowsHeldByAnImportedOrderAreImported_WithoutTheLostOrderRemark()
    {
        var stock = Rows<List<UpStock>>("medicationStockRouter.list").ToDictionary(x => x.Id);

        var reserved = UpstreamMapper.MapStock(stock[790202], UpstreamMapper.StockOrderRole.ReservedForImportedOrder);
        var dispensed = UpstreamMapper.MapStock(stock[790203], UpstreamMapper.StockOrderRole.DispensedForImportedOrder);

        // The order reserves (or dispenses) the units, so the batch is plain active stock with upstream's remarks.
        await Assert.That(reserved).IsEqualTo((StockStatus.Active, (string?)null, (string?)null));
        await Assert.That(dispensed).IsEqualTo((StockStatus.Active, (string?)null, (string?)null));
        // The role changes nothing for rows of other statuses.
        await Assert.That(UpstreamMapper.MapStock(stock[790201], UpstreamMapper.StockOrderRole.None))
            .IsEqualTo(UpstreamMapper.MapStock(stock[790201]));
    }

    private static readonly DateTimeOffset ConsultDate = DateTimeOffset.Parse("2025-06-01T03:30:00Z");

    private static UpStock Row(int id, int brand, int quantity, string status) =>
        new(id, brand, quantity, DateTimeOffset.Parse("2027-01-01T00:00:00Z"), "Shelf", status, null);

    /// <summary>A snapshot with two ingredients (brands 1 and 2 of ingredient 10, brand 3 of ingredient 20) and two consults on visits 100 and 101.</summary>
    private static UpstreamSnapshot OrderSnapshot(
        IReadOnlyList<UpStock> stock,
        IReadOnlyList<UpOrder> orders,
        IReadOnlyList<UpOrderItem> items,
        IReadOnlyList<UpStockStatusChange>? changes = null,
        IReadOnlyList<UpConsult>? consults = null
    ) =>
        new()
        {
            VillageCodes = [], Patients = [], Visits = [], Vitals = [], Puberty = [], Eyesight = [], Referrals = [],
            ReferralPartners = [], Ingredients = [], Broadcasts = [],
            Consults = consults ?? [
                new UpConsult(7, ConsultDate, null, null, null, null, Guid.Empty, 100, []),
                new UpConsult(8, ConsultDate.AddDays(1), null, null, null, null, Guid.Empty, 101, []),
            ],
            Brands = [new UpBrand(1, "A", 10, null), new UpBrand(2, "B", 10, null), new UpBrand(3, "C", 20, null)],
            Stock = stock, Orders = orders, OrderItems = items, StockStatusChanges = changes ?? [],
        };

    [Test]
    public async Task OrderPlanner_MapsPendingApprovedAndCancelledOrders_WithTheirAllocationsAndTimes()
    {
        var user1 = Guid.NewGuid();
        var user2 = Guid.NewGuid();
        var reservedAt = DateTimeOffset.Parse("2025-06-01T04:00:00Z");
        var dispensedAt = DateTimeOffset.Parse("2025-06-01T09:00:00Z");
        var up = OrderSnapshot(
            [Row(1, 1, 20, "reserved"), Row(2, 2, 10, "reserved"), Row(3, 1, 6, "dispensed"), Row(4, 1, 15, "active")],
            [
                new UpOrder(1, 7, "1 daily", "PENDING", 30),
                new UpOrder(2, 7, "2 daily", "APPROVED", 6),
                new UpOrder(3, 8, "as needed", "CANCELLED", 15),
            ],
            [new UpOrderItem(1, 1), new UpOrderItem(1, 2), new UpOrderItem(2, 3), new UpOrderItem(3, 4)],
            [
                new UpStockStatusChange(1, "active", "reserved", user1, reservedAt.AddMinutes(1)),
                new UpStockStatusChange(2, "", "reserved", user1, reservedAt),
                new UpStockStatusChange(3, "active", "reserved", user1, reservedAt),
                new UpStockStatusChange(3, "reserved", "dispensed", user2, dispensedAt),
            ]
        );

        var plan = OrderPlanner.Plan(up);

        await Assert.That(plan.Failures).IsEmpty();
        await Assert.That(plan.Total).IsEqualTo(3);
        var pending = plan.Orders.Single(x => x.Id == 1);
        await Assert.That(pending.Status).IsEqualTo(OrderStatus.Pending);
        await Assert.That(pending.ConsultId).IsEqualTo(7);
        await Assert.That(pending.IngredientId).IsEqualTo(10);
        await Assert.That(pending.Quantity).IsEqualTo(30);
        await Assert.That(pending.DosageInstructions).IsEqualTo("1 daily");
        // Each row's quantity is what it contributes; the order is created when its first row was reserved.
        await Assert.That(pending.Allocations).IsEquivalentTo(new[] { new PlannedAllocation(1, 20), new PlannedAllocation(2, 10) });
        await Assert.That(pending.CreatedAt).IsEqualTo(reservedAt);
        await Assert.That(pending.CreatedAtIsFallback).IsFalse();
        var approved = plan.Orders.Single(x => x.Id == 2);
        await Assert.That(approved.Status).IsEqualTo(OrderStatus.Dispensed);
        await Assert.That(approved.DispensedAt).IsEqualTo(dispensedAt);
        await Assert.That(approved.DispensedBy).IsEqualTo(user2);
        await Assert.That(approved.Allocations).IsEquivalentTo(new[] { new PlannedAllocation(3, 6) });
        // Its batch is logged as created no later than the order was.
        await Assert.That(plan.DispensedStock[3]).IsEqualTo(reservedAt);
        // A cancelled order holds nothing; its rows are back on the shelf. It has no time but its consult's.
        var cancelled = plan.Orders.Single(x => x.Id == 3);
        await Assert.That(cancelled.Status).IsEqualTo(OrderStatus.Cancelled);
        await Assert.That(cancelled.Allocations).IsEmpty();
        await Assert.That(cancelled.IngredientId).IsEqualTo(10);
        await Assert.That(cancelled.CreatedAt).IsEqualTo(ConsultDate.AddDays(1));
        await Assert.That(cancelled.CreatedAtIsFallback).IsTrue();
        await Assert.That(plan.ReservedStock.Order().ToArray()).IsEquivalentTo(new[] { 1, 2 });
        await Assert.That(plan.DispensedStock.Keys.ToArray()).IsEquivalentTo(new[] { 3 });
    }

    [Test]
    public async Task OrderPlanner_WithoutALog_UsesTheConsultDate_AndLeavesTheDispensingUnknown()
    {
        var up = OrderSnapshot(
            [Row(3, 1, 6, "dispensed")],
            [new UpOrder(2, 7, "x", "APPROVED", 6)],
            [new UpOrderItem(2, 3)]
        );

        var approved = OrderPlanner.Plan(up).Orders.Single();

        await Assert.That(approved.CreatedAt).IsEqualTo(ConsultDate);
        await Assert.That(approved.CreatedAtIsFallback).IsTrue();
        await Assert.That(approved.DispensedAt).IsNull();
        await Assert.That(approved.DispensedBy).IsNull();
    }

    [Test]
    public async Task OrderPlanner_ReportsEachOrderThatDoesNotFit_WithItsReason_AndImportsTheRest()
    {
        var up = OrderSnapshot(
            [
                Row(1, 1, 20, "reserved"), Row(2, 1, 5, "reserved"), Row(3, 3, 2, "reserved"), Row(4, 2, 4, "active"),
                Row(8, 1, 3, "reserved"), Row(6, 1, 0, "reserved"), Row(7, 1, 8, "reserved"),
            ],
            [
                new UpOrder(1, 7, "ok", "PENDING", 20),
                new UpOrder(2, 7, "legacy", "PENDING", 5),
                new UpOrder(3, 7, "short", "PENDING", 9),
                new UpOrder(4, 7, "claims the row of 1", "PENDING", 20),
                new UpOrder(5, 7, "two ingredients", "PENDING", 7),
                new UpOrder(6, 7, "row not reserved", "PENDING", 4),
                new UpOrder(7, 7, "approved but still reserved", "APPROVED", 3),
                new UpOrder(8, 7, "no such status", "SHIPPED", 3),
                new UpOrder(9, 7, "no units", "PENDING", 0),
                new UpOrder(10, 999, "consult is missing", "PENDING", 8),
                new UpOrder(11, 7, "empty row", "PENDING", 1),
                new UpOrder(12, 7, "row not returned", "PENDING", 1),
                new UpOrder(13, 7, "wins the row after all", "PENDING", 8),
            ],
            [
                new UpOrderItem(1, 1), new UpOrderItem(3, 2), new UpOrderItem(4, 1), new UpOrderItem(5, 1), new UpOrderItem(5, 3),
                new UpOrderItem(6, 4), new UpOrderItem(7, 8), new UpOrderItem(8, 1), new UpOrderItem(9, 1), new UpOrderItem(10, 7),
                new UpOrderItem(11, 6), new UpOrderItem(12, 99), new UpOrderItem(13, 7),
            ]
        );

        var plan = OrderPlanner.Plan(up);

        var failures = plan.Failures.ToDictionary(x => x.Key, x => x.Reason);
        await Assert.That(plan.Orders.Select(x => x.Id).Order().ToArray()).IsEquivalentTo(new[] { 1, 13 });
        await Assert.That(failures.Keys.Order().ToArray()).IsEquivalentTo(new[] { "10", "11", "12", "2", "3", "4", "5", "6", "7", "8", "9" }.Order().ToArray());
        await Assert.That(failures["2"]).Contains("no order_items");
        await Assert.That(failures["3"]).Contains("add up to 5 but the order is for 9");
        await Assert.That(failures["4"]).Contains("already held by order 1");
        await Assert.That(failures["5"]).Contains("2 different active ingredients");
        await Assert.That(failures["6"]).Contains("'active'").And.Contains("'reserved'");
        await Assert.That(failures["7"]).Contains("'reserved'").And.Contains("'dispensed'");
        await Assert.That(failures["8"]).Contains("unknown order status 'SHIPPED'");
        await Assert.That(failures["9"]).Contains("not positive");
        await Assert.That(failures["10"]).Contains("consult 999");
        await Assert.That(failures["11"]).Contains("has quantity 0");
        await Assert.That(failures["12"]).Contains("stock row 99 was not returned");
        // A failed order claims nothing: row 7 goes to order 13 (order 10 failed first), and 5/6 stay plain stock.
        await Assert.That(plan.ReservedStock.Order().ToArray()).IsEquivalentTo(new[] { 1, 7 });
        await Assert.That(plan.DispensedStock).IsEmpty();
    }

    [Test]
    public async Task OrderPlanner_FromTheTrpcSource_FindsTheConsultThroughTheVisit_OnlyWhenThereIsOne()
    {
        var consults = new[]
        {
            new UpConsult(7, ConsultDate, null, null, null, null, Guid.Empty, 100, []),
            new UpConsult(8, ConsultDate, null, null, null, null, Guid.Empty, 101, []),
            new UpConsult(9, ConsultDate, null, null, null, null, Guid.Empty, 101, []),
        };
        var up = OrderSnapshot(
            [Row(1, 1, 5, "reserved"), Row(2, 1, 6, "reserved"), Row(3, 1, 7, "reserved")],
            [
                new UpOrder(1, null, "one consult", "PENDING", 5, VisitId: 100),
                new UpOrder(2, null, "two consults", "PENDING", 6, VisitId: 101),
                new UpOrder(3, null, "no consult", "PENDING", 7, VisitId: 102),
            ],
            [new UpOrderItem(1, 1), new UpOrderItem(2, 2), new UpOrderItem(3, 3)],
            consults: consults
        );

        var plan = OrderPlanner.Plan(up);

        await Assert.That(plan.Orders.Single().ConsultId).IsEqualTo(7);
        var failures = plan.Failures.ToDictionary(x => x.Key, x => x.Reason);
        await Assert.That(failures["2"]).Contains("visit 101 has 2 consults").And.Contains("--upstream-db");
        await Assert.That(failures["3"]).Contains("visit 102 has no consult");
    }

    [Test]
    public async Task OrderPlanner_WithoutOrders_PlansNothing()
    {
        var up = OrderSnapshot([Row(1, 1, 5, "reserved")], [], []);
        await Assert.That(OrderPlanner.Plan(new UpstreamSnapshot
        {
            VillageCodes = [], Patients = [], Visits = [], Vitals = [], Puberty = [], Eyesight = [], Referrals = [],
            ReferralPartners = [], Ingredients = [], Broadcasts = [], Consults = [], Brands = [], Stock = up.Stock,
        }).Total).IsEqualTo(0);
        await Assert.That(OrderPlanner.Plan(up).ReservedStock).IsEmpty();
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
