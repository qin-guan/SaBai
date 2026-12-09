using SaBai.API.Sync;
using System.Globalization;
using System.Reflection;
using System.Text.Json.Serialization;
using SaBai.API.Domain;
using SaBai.Import.Upstream;

namespace SaBai.Import.Importing;

/// <summary>A row that cannot be mapped onto the SaBai model.</summary>
public sealed class MappingException(string message) : Exception(message);

/// <summary>
/// Pure field mapping from upstream rows onto SaBai entities. The same <c>Apply</c> methods are
/// used for new and existing rows, so a re-run with unchanged upstream data changes nothing.
/// </summary>
public static class UpstreamMapper
{
    /// <summary>Remark added to batches that were reserved upstream for an order that is not imported (see README, pharmacy).</summary>
    public const string ReservedRemark =
        "[Imported: reserved upstream for an order that could not be imported]";

    public static void Apply(UpVillageCode up, VillageCode target)
    {
        target.Code = Required(up.Code, "code");
        target.Name = Required(up.Name, "name");
        target.ColorHex = Required(up.ColorHex, "colorHex");
        target.IsVisible = up.IsVisible;
        target.CreatedAt = up.CreatedAt;
    }

    /// <param name="villageCodeId">Village of the patient's latest upstream visit, if any.</param>
    public static void Apply(UpPatient up, Patient target, Guid? villageCodeId, DateTimeOffset createdAt)
    {
        target.Name = Required(up.Name, "name").Trim();
        target.IdentificationNumber = Optional(up.IdentificationNumber);
        target.ContactNo = Optional(up.ContactNo);
        target.Gender = ParseGender(up.Gender);
        target.DateOfBirth = up.DateOfBirth;
        target.DrugAllergy = (up.DrugAllergy ?? "").Trim();
        target.HasPoorCard = up.HasPoorCard;
        target.HasBS2Card = up.HasBS2Card;
        target.HasSabaiCard = up.HasSabaiCard;
        target.VillageCodeId = villageCodeId;
        target.CreatedAt = createdAt;
    }

    public static void Apply(UpVisit up, Visit target, Guid villageCodeId)
    {
        target.PatientId = DeterministicIds.Patient(up.PatientId);
        target.VillageCodeId = villageCodeId;
        target.Date = up.Date;
        // Remarks entered in SaBai are never overwritten: a re-run only fills an empty value.
        if (string.IsNullOrWhiteSpace(target.RegistrationRemarks))
        {
            target.RegistrationRemarks = VisitRemarks.Normalize(up.RegistrationRemarks);
        }
    }

    public static void Apply(UpVitals up, Vitals target, DateTimeOffset visitDate)
    {
        target.VisitId = DeterministicIds.Visit(up.VisitId);
        target.Height = Decimal(up.Height, "height");
        target.Weight = Decimal(up.Weight, "weight");
        target.Temperature = Decimal(up.Temperature, "temperature");
        target.Systolic = up.Systolic;
        target.Diastolic = up.Diastolic;
        target.HeartRate = up.HeartRate;
        target.HemocueCount = Decimal(up.HemocueCount, "hemocueCount");
        target.DiabetesMellitus = up.DiabetesMellitus;
        target.UrineTest = up.UrineTest;
        target.BloodGlucoseNonFasting = Decimal(up.BloodGlucoseNonFasting, "bloodGlucoseNonFasting");
        target.BloodGlucoseFasting = Decimal(up.BloodGlucoseFasting, "bloodGlucoseFasting");
        target.Hba1c = Decimal(up.Hba1c, "hba1c");
        target.Others = up.Others;
        // Upstream does not record when vitals were taken; the visit date is the closest value.
        target.RecordedAt = visitDate;
    }

    public static void Apply(UpPuberty up, PubertyAssessment target)
    {
        target.VitalsId = DeterministicIds.Vitals(up.VitalId);
        target.Pubarche = up.Pubarche;
        target.PubarcheAge = up.PubarcheAge;
        target.Thelarche = up.Thelarche;
        target.ThelarcheAge = up.ThelarcheAge;
        target.Menarche = up.Menarche;
        target.MenarcheAge = up.MenarcheAge;
        target.VoiceChange = up.VoiceChange;
        target.VoiceChangeAge = up.VoiceChangeAge;
        target.TesticularGrowth = up.TesticularGrowth;
        target.TesticularGrowthAge = up.TesticularGrowthAge;
        target.AdditionalNotes = up.AdditionalNotes;
    }

    public static void Apply(UpChildVitals up, ChildVitals target)
    {
        target.VitalsId = DeterministicIds.Vitals(up.VitalId);
        target.GrossMotor = up.GrossMotor;
        target.RedReflex = up.RedReflex;
        target.Scoliosis = up.Scoliosis;
        target.Pallor = up.Pallor;
        target.OralCavity = up.OralCavity;
        target.Heart = up.Heart;
        target.Abdomen = up.Abdomen;
        target.Lungs = up.Lungs;
        target.HernialOrifices = up.HernialOrifices;
    }

    /// <summary>
    /// Upstream's dental enums are the same scales as SaBai's, spelled as Postgres enum labels
    /// (<c>'3+ times'</c>, <c>'non-cavitated'</c>, ...). Yes/no examination findings are
    /// booleans upstream and absent/present here; "done / not done" treatments become
    /// <c>true</c>/<c>false</c>. Upstream records no treatment dates. The dental referral columns
    /// (<c>referred_for</c>, priority, notes, recommended facility) are not part of the consult: they become
    /// an ordinary referral (see <see cref="ApplyDentalReferral"/>). The mouth photo
    /// is linked by the media phase once the file is copied.
    /// </summary>
    public static void Apply(UpDental up, DentalConsult target, DateTimeOffset? fallbackRecordedAt)
    {
        target.VisitId = DeterministicIds.Visit(up.VisitId ?? throw new MappingException("it has no visit"));
        target.PreviousDentalVisit = YesNo(up.PreviousDentalVisit, "previous_dental_visit");
        target.PreviousDentalTreatment = YesNo(up.PreviousDentalTreatment, "previous_dental_treatment");
        target.Toothache = up.Toothache;
        target.Extraction = up.Extraction;
        target.DentalTrauma = up.DentalTrauma;
        target.CurrentToothache = up.CurrentToothache;
        target.ToothSensitivity = up.ToothSensitivity;
        target.BleedingGums = up.BleedingGums;
        // Upstream migration 0045 (#539) replaced the options with daily ones; an older database still has the old
        // labels, which become the daily option upstream's migration moved them to ("twice" becomes SaBai's twice a day).
        var brushing = BrushingFrequencies.Current(Label(up.BrushingFrequency, "brushing_frequency", new Dictionary<string, BrushingFrequency>
        {
            ["more than twice a day"] = BrushingFrequency.MoreThanTwiceADay,
            ["once a day"] = BrushingFrequency.OnceADay,
            ["less than once a day"] = BrushingFrequency.LessThanOnceADay,
            ["never"] = BrushingFrequency.Never,
            ["once"] = BrushingFrequency.Once,
            ["twice"] = BrushingFrequency.Twice,
            ["3+ times"] = BrushingFrequency.ThreeOrMore,
            ["occasionally"] = BrushingFrequency.Occasionally,
        }));
        // SaBai's twice a day is written upstream as "once a day" (upstream has no such option): reading that
        // back must not undo it.
        if (!(target.BrushingFrequency == BrushingFrequency.TwiceADay && brushing == BrushingFrequency.OnceADay))
            target.BrushingFrequency = brushing;
        target.FluorideToothpaste = YesNo(up.FluorideToothpaste, "fluoride_toothpaste");
        target.SugarConsumption = Label(up.SugarConsumption, "sugar_consumption", new Dictionary<string, SugarConsumption>
        {
            ["low"] = SugarConsumption.Low,
            ["moderate"] = SugarConsumption.Moderate,
            ["high"] = SugarConsumption.High,
        });
        target.OtherDentalHistory = up.OtherDentalHistory;
        target.ChiefComplaint = up.ChiefComplaint;
        target.FacialSymmetry = Label(up.FacialSymmetry, "facial_symmetry", new Dictionary<string, FacialSymmetry>
        {
            ["normal"] = FacialSymmetry.Normal,
            ["asymmetrical"] = FacialSymmetry.Asymmetrical,
        });
        target.FacialSwelling = Present(up.FacialSwelling);
        target.Lymphadenopathy = Label(up.Lymphadenopathy, "lymphadenopathy", new Dictionary<string, Lymphadenopathy>
        {
            ["absent"] = Lymphadenopathy.Absent,
            ["present"] = Lymphadenopathy.Present,
            ["not assessed"] = Lymphadenopathy.NotAssessed,
        });
        target.MouthOpening = Label(up.MouthOpening, "mouth_opening", new Dictionary<string, MouthOpening>
        {
            ["normal"] = MouthOpening.Normal,
            ["limited"] = MouthOpening.Limited,
        });
        target.OralHygiene = Label(up.OralHygiene, "oral_hygiene", new Dictionary<string, OralHygiene>
        {
            ["good"] = OralHygiene.Good,
            ["fair"] = OralHygiene.Fair,
            ["poor"] = OralHygiene.Poor,
        });
        target.Plaque = Label(up.Plaque, "plaque", new Dictionary<string, PlaqueLevel>
        {
            ["none"] = PlaqueLevel.None,
            ["mild"] = PlaqueLevel.Mild,
            ["moderate"] = PlaqueLevel.Moderate,
            ["heavy"] = PlaqueLevel.Heavy,
        });
        target.Calculus = Present(up.Calculus);
        target.GingivalCondition = Label(up.GingivalCondition, "gingival_condition", new Dictionary<string, GingivalCondition>
        {
            ["healthy"] = GingivalCondition.Healthy,
            ["inflamed"] = GingivalCondition.Inflamed,
            ["bleeding"] = GingivalCondition.Bleeding,
        });
        target.Caries = Label(up.Caries, "caries", new Dictionary<string, CariesStatus>
        {
            ["absent"] = CariesStatus.Absent,
            ["non-cavitated"] = CariesStatus.NonCavitated,
            ["cavitated"] = CariesStatus.Cavitated,
        });
        target.MissingTeeth = Present(up.MissingTeeth);
        target.FracturedTeeth = Present(up.FracturedTeeth);
        target.MucosalLesions = Present(up.MucosalLesions);
        target.Malocclusion = Label(up.Malocclusion, "malocclusion", new Dictionary<string, Malocclusion>
        {
            ["not suspected"] = Malocclusion.NotSuspected,
            ["suspected"] = Malocclusion.Suspected,
        });
        target.Diagnoses = [.. (up.Diagnoses ?? []).Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => x.Trim())];
        target.FluorideDone = Done(up.FluorideStatus, "fluoride_status");
        target.FluorideOperator = up.FluorideOperator;
        target.FluorideToothNumbers = up.FluorideToothNumber;
        target.SealantDone = Done(up.SealantStatus, "sealant_status");
        target.SealantOperator = up.SealantOperator;
        target.SealantToothNumbers = up.SealantToothNumber;
        target.SdfDone = Done(up.SdfStatus, "sdf_status");
        target.SdfOperator = up.SdfOperator;
        target.SdfToothNumbers = up.SdfToothNumber;
        target.ScalingDone = Done(up.ScalingStatus, "scaling_status");
        target.ScalingOperator = up.ScalingOperator;
        target.ScalingToothNumbers = up.ScalingToothNumber;
        target.Remarks = up.Remarks;
        target.RecordedAt = up.CreatedAt ?? fallbackRecordedAt;
    }

    private static YesNoUnknown? YesNo(string? value, string field) =>
        Label(value, field, new Dictionary<string, YesNoUnknown>
        {
            ["yes"] = YesNoUnknown.Yes,
            ["no"] = YesNoUnknown.No,
            ["unknown"] = YesNoUnknown.Unknown,
        });

    private static bool? Done(string? value, string field) =>
        value switch
        {
            null => null,
            "done" => true,
            "not done" => false,
            _ => throw new MappingException($"unknown {field} '{value}'"),
        };

    private static AbsentPresent? Present(bool? value) =>
        value switch
        {
            null => null,
            true => AbsentPresent.Present,
            false => AbsentPresent.Absent,
        };

    private static T? Label<T>(string? value, string field, Dictionary<string, T> labels)
        where T : struct, Enum =>
        value is null ? null
        : labels.TryGetValue(value, out var mapped) ? mapped
        : throw new MappingException($"unknown {field} '{value}'");

    public static void Apply(UpEyesight up, Eyesight target, DateTimeOffset visitDate)
    {
        target.VisitId = DeterministicIds.Visit(up.VisitId);
        target.LeftEyeDegree = up.LeftEyeDegree;
        target.RightEyeDegree = up.RightEyeDegree;
        target.LeftEyePinhole = up.LeftEyePinhole;
        target.RightEyePinhole = up.RightEyePinhole;
        target.LeftAstigmatism = up.LeftAstigmatism;
        target.RightAstigmatism = up.RightAstigmatism;
        target.Comments = up.Comments;
        target.LeftPrescribedGlassesDegree = up.LeftPrescribedGlassesDegree;
        target.RightPrescribedGlassesDegree = up.RightPrescribedGlassesDegree;
        target.LeftEyeDegreeAfterGlasses = up.LeftEyeDegreeAfterGlasses;
        target.RightEyeDegreeAfterGlasses = up.RightEyeDegreeAfterGlasses;
        target.LowVisionResults = up.LowVisionResults is { IsEmpty: false } results ? results.Copy() : null;
        target.RecordedAt = visitDate;
    }

    /// <param name="referralSummary">
    /// The consult's referral summary: SaBai keeps one on the consult as well as on each referral
    /// (editing it there updates the referrals'). Upstream has it on the referrals only, so the
    /// caller passes the summary of the consult's first referral that has one (see <see cref="ConsultSummary"/>).
    /// </param>
    public static void Apply(UpConsult up, Consult target, Guid doctorId, string? referralSummary = null)
    {
        target.ReferralSummary = referralSummary;
        target.VisitId = DeterministicIds.Visit(up.VisitId);
        target.Date = up.Date;
        target.PastMedicalHistory = up.PastMedicalHistory;
        target.Consultation = up.Consultation;
        target.TreatmentPlan = up.TreatmentPlan;
        target.Remarks = up.Remarks;
        target.DoctorId = doctorId;
    }

    /// <summary>What an upstream diagnosis with blank details is imported as.</summary>
    public const string EmptyDiagnosisDetails = "NIL";

    public static void Apply(UpDiagnosis up, Diagnosis target)
    {
        // Upstream has diagnoses with blank details; SaBai requires some text, so they are imported as "NIL".
        var (category, details) = MapDiagnosis(up.Category, string.IsNullOrWhiteSpace(up.Details) ? EmptyDiagnosisDetails : up.Details);
        target.ConsultId = DeterministicIds.Consult(up.ConsultId);
        target.Category = category;
        target.Details = details;
    }

    /// <summary>The SaBai rows a referral points at, resolved by the caller (null: not set).</summary>
    public sealed record ReferralLinks(
        Guid? ReferredTo = null, Guid? Run = null, Guid? MemberInCharge = null, Guid? MemberOnRun = null, Guid? MemberWhoPaid = null,
        Guid? Visit = null, Guid? DentalConsult = null);

    /// <summary>
    /// Upstream states by name. Upstream now has New, Seen and Completed (migration 0034 dropped
    /// the others); older deployments may still return Outgoing, CompletedSuccess, CompletedFailure
    /// and None, which SaBai's <see cref="ReferralState"/> still has, so every value maps to the
    /// state of the same name and nothing is merged or lost.
    /// </summary>
    public static ReferralState MapReferralState(string? value) =>
        value switch
        {
            "New" => ReferralState.New,
            "Seen" => ReferralState.Seen,
            "Completed" => ReferralState.Completed,
            "Outgoing" => ReferralState.Outgoing,
            "CompletedSuccess" => ReferralState.CompletedSuccess,
            "CompletedFailure" => ReferralState.CompletedFailure,
            "None" => ReferralState.None,
            _ => throw new MappingException($"unknown referral state '{value}'"),
        };

    /// <summary>The summary SaBai stores: trimmed, at most 255 characters, blank as null (as the API does).</summary>
    public static string? Summary(string? value)
    {
        var trimmed = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        return trimmed is { Length: > 255 } ? throw new MappingException("referral summary is longer than 255 characters") : trimmed;
    }

    /// <summary>The consult's summary: that of its first (lowest id) referral that has one.</summary>
    public static string? ConsultSummary(IEnumerable<UpReferral> referralsOfConsult) =>
        referralsOfConsult.OrderBy(x => x.Id).Select(x => Summary(x.ReferralSummary)).FirstOrDefault(x => x is not null);

    /// <summary>
    /// Upstream's one <c>referral_outcome</c> column is "the outcome as reported at the referral
    /// party": before #423 it was typed on the referral's page, since then in the party section.
    /// SaBai keeps two fields (the page's "Referral Outcome" and the party section's "Referral party
    /// results"), and the column cannot say which one a row was written for, so both get the text:
    /// every SaBai screen shows what upstream recorded and nothing is dropped.
    /// A referral without a consult is a dental referral: Kind Dental, linked to the dental consult the
    /// caller found for it (<see cref="ReferralLinks.DentalConsult"/>).
    /// </summary>
    public static void Apply(UpReferral up, Referral target, ReferralLinks? links = null)
    {
        links ??= new ReferralLinks();
        if (up.ConsultId is { } consultId)
        {
            target.Kind = ReferralKind.Medical;
            target.ConsultId = DeterministicIds.Consult(consultId);
            target.DentalConsultId = null;
        }
        else
        {
            target.Kind = ReferralKind.Dental;
            target.ConsultId = null;
            target.DentalConsultId = links.DentalConsult ?? throw new MappingException("it has no consult and no dental consult");
        }

        // The visit of the referral's consult or dental consult, which the caller looks up.
        if (links.Visit is { } visit)
        {
            target.VisitId = visit;
        }

        target.ReferredFor = Required(up.ReferredFor, "referredFor");
        target.ReferralSummary = Summary(up.ReferralSummary);
        target.ReferralNotes = up.ReferralNotes;
        target.ReferralState = MapReferralState(up.ReferralState);
        target.ReferralOutcome = up.ReferralOutcome;
        target.ReferralPartyResults = up.ReferralOutcome;
        target.CreatedAt = up.CreatedAt;

        // Referral booth section
        target.ReferredToId = links.ReferredTo;
        target.MemberInChargeId = links.MemberInCharge;
        target.GuardiansContacted = Label(up.GuardiansContacted, "guardians_contacted", new Dictionary<string, GuardiansContacted>
        {
            ["Yes"] = GuardiansContacted.Yes,
            ["No"] = GuardiansContacted.No,
            ["NotApplicable"] = GuardiansContacted.NotApplicable,
        });
        target.ClassOfService = Label(up.ClassOfService, "class_of_service", new Dictionary<string, ReferralServiceClass>
        {
            ["ChronicManagement"] = ReferralServiceClass.ChronicManagement,
            ["ImagingDiagnostics"] = ReferralServiceClass.ImagingDiagnostics,
            ["DefinitiveTreatment"] = ReferralServiceClass.DefinitiveTreatment,
            ["SymptomaticTreatment"] = ReferralServiceClass.SymptomaticTreatment,
        });
        target.DescriptionOfService = up.DescriptionOfService;
        target.PatientSummaryFromScreening = up.PatientSummaryFromScreening;
        target.RemarksAtBooth = up.RemarksAtBooth;
        target.ReferralRunId = links.Run;

        // Referral party section
        target.MemberOnRunId = links.MemberOnRun;
        target.PresentAtReferralParty = up.PresentAtReferralParty;
        target.FollowUp = up.FollowUp;
        target.DoctorsUpdated = up.DoctorsUpdated;

        // Money section
        target.AmountPaidUsd = Decimal(up.AmountPaidUsd, "amountPaidUsd");
        target.AmountPaidRiels = up.AmountPaidRiels;
        target.MemberWhoPaidId = links.MemberWhoPaid;
    }

    /// <summary>
    /// Whether an upstream <c>dental</c> row records a referral: a reason other than <c>'not referred'</c>,
    /// notes or a recommended facility (a priority alone does not count).
    /// </summary>
    public static bool HasDentalReferral(UpDental up) =>
        (!string.IsNullOrWhiteSpace(up.ReferredFor)
            && !string.Equals(up.ReferredFor, "not referred", StringComparison.OrdinalIgnoreCase))
        || !string.IsNullOrWhiteSpace(up.ReferralNotes)
        || !string.IsNullOrWhiteSpace(up.RecommendedFacility);

    /// <summary>
    /// Upstream keeps a dental referral as four columns of the <c>dental</c> row; here it is an ordinary
    /// referral of kind Dental, linked to the imported dental consult and its visit. Only what upstream
    /// holds is set (reason as text, priority, notes, recommended facility, creation time = the dental
    /// row's), so a re-run never undoes what SaBai did with the referral afterwards (state, booth, run).
    /// A reason of <c>'not referred'</c> with notes or a facility becomes the text "Not referred"; a missing
    /// reason becomes <see cref="DentalReferralReason.NoReason"/>.
    /// </summary>
    public static void ApplyDentalReferral(UpDental up, Referral target, DateTimeOffset? fallbackCreatedAt)
    {
        var visit = DeterministicIds.Visit(up.VisitId ?? throw new MappingException("it has no visit"));
        target.Kind = ReferralKind.Dental;
        target.VisitId = visit;
        target.DentalConsultId = DeterministicIds.Dental(up.Id);
        target.ConsultId = null;
        target.ReferredFor = string.IsNullOrWhiteSpace(up.ReferredFor)
            ? DentalReferralReason.NoReason
            : DentalReferralReason.FromUpstream(
                DentalReferralReason.UpstreamLabels.FirstOrDefault(x => string.Equals(x, up.ReferredFor.Trim(), StringComparison.OrdinalIgnoreCase))
                    ?? throw new MappingException($"unknown referred_for '{up.ReferredFor}'"));
        target.ReferralNotes = string.IsNullOrWhiteSpace(up.ReferralNotes) ? null : up.ReferralNotes;
        target.Priority = Label(up.ReferralPriority, "referral_priority", new Dictionary<string, ReferralPriority>
        {
            ["urgent"] = ReferralPriority.Urgent,
            ["early"] = ReferralPriority.Early,
            ["routine"] = ReferralPriority.Routine,
        });
        target.RecommendedFacility = string.IsNullOrWhiteSpace(up.RecommendedFacility) ? null : up.RecommendedFacility;
        if (target.CreatedAt == default)
        {
            target.CreatedAt = up.CreatedAt ?? fallbackCreatedAt ?? default;
        }
    }

    /// <summary>
    /// The priority and recommended facility upstream keeps on a dental row, put on a dental referral
    /// from upstream's referrals table (those have no such columns). Only values upstream holds are set.
    /// </summary>
    public static void ApplyDentalReferralExtras(UpDental up, Referral target)
    {
        target.Priority = Label(up.ReferralPriority, "referral_priority", new Dictionary<string, ReferralPriority>
        {
            ["urgent"] = ReferralPriority.Urgent,
            ["early"] = ReferralPriority.Early,
            ["routine"] = ReferralPriority.Routine,
        }) ?? target.Priority;
        if (!string.IsNullOrWhiteSpace(up.RecommendedFacility))
        {
            target.RecommendedFacility = up.RecommendedFacility;
        }

        // Upstream migration 0046 (#543) keeps a dental referral as a referrals row its trigger fills from the
        // dental row: referred_for is just "Dental" and the summary is "<reason> · <priority>". The reason
        // comes from the dental row instead, and the made-up summary is not kept as one.
        if (string.Equals(target.ReferredFor?.Trim(), UpstreamDentalReferredFor, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(up.ReferredFor)
            && !string.Equals(up.ReferredFor.Trim(), "not referred", StringComparison.OrdinalIgnoreCase))
        {
            var reason = DentalReferralReason.UpstreamLabels.FirstOrDefault(x => string.Equals(x, up.ReferredFor.Trim(), StringComparison.OrdinalIgnoreCase));
            if (reason is not null)
            {
                target.ReferredFor = DentalReferralReason.FromUpstream(reason);
            }

            var derived = string.Join(" · ", new[] { up.ReferredFor, up.ReferralPriority }.Where(x => !string.IsNullOrEmpty(x)));
            if (string.Equals(target.ReferralSummary, derived, StringComparison.Ordinal))
            {
                target.ReferralSummary = null;
            }

            if (string.IsNullOrWhiteSpace(target.ReferralNotes) && !string.IsNullOrWhiteSpace(up.ReferralNotes))
            {
                target.ReferralNotes = up.ReferralNotes;
            }
        }
    }

    /// <summary>The referred_for upstream's dental referral trigger (migration 0046) writes on the referrals row.</summary>
    public const string UpstreamDentalReferredFor = "Dental";

    /// <summary>
    /// A bus run. Past dates are fine here: the API refuses them when a run is created or moved,
    /// but the import copies history.
    /// </summary>
    public static void Apply(UpReferralRun up, ReferralRun target)
    {
        target.Date = DateOnly.TryParseExact(up.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new MappingException($"run date '{up.Date}' is not a date (yyyy-MM-dd)");
        target.Time = TimeOnly.TryParse(up.Time, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)
            ? new TimeOnly(time.Hour, time.Minute, time.Second)
            : throw new MappingException($"run time '{up.Time}' is not a time (HH:mm:ss)");
        target.IsAcceptingNewReferrals = up.IsAcceptingNewReferrals;
        target.CreatedAt = up.CreatedAt;
    }

    public static void Apply(UpReferralPartner up, ReferralPartner target)
    {
        target.Name = Required(up.Name, "name");
        target.Remarks = up.Remarks;
        target.IsActive = up.IsActive;
        target.CreatedAt = up.CreatedAt;
    }

    public static void Apply(UpIngredient up, MedicationActiveIngredient target)
    {
        target.Name = Required(up.Name, "name");
        target.UnitOfMeasurement = Required(up.UnitOfMeasurement, "unitOfMeasurement");
        target.FallBelow = up.FallBelow;
        target.Remarks = up.Remarks;
    }

    public static void Apply(UpBrand up, MedicationBrand target)
    {
        target.Name = Required(up.Name, "name");
        target.ActiveIngredientId = DeterministicIds.Ingredient(up.ActiveIngredientId);
        target.Remarks = up.Remarks;
    }

    public static void Apply(UpBroadcast up, Broadcast target, string? senderName)
    {
        target.Title = Required(up.Title, "title");
        target.Body = Required(up.Body, "body");
        target.Severity = up.Severity switch
        {
            "info" => BroadcastSeverity.Info,
            "warning" => BroadcastSeverity.Warning,
            "critical" => BroadcastSeverity.Critical,
            _ => throw new MappingException($"unknown broadcast severity '{up.Severity}'"),
        };
        target.CreatedBy = senderName;
        target.CreatedAt = up.CreatedAt;
        target.PublishedAt = up.PublishedAt;
        target.Attempts = up.Attempts;
    }

    /// <summary>Whether an order that is imported holds an upstream stock row (see <see cref="OrderPlanner"/>).</summary>
    public enum StockOrderRole
    {
        /// <summary>No imported order refers to the row.</summary>
        None,

        /// <summary>A <c>reserved</c> row held by an imported pending order: its units are reserved on the batch.</summary>
        ReservedForImportedOrder,

        /// <summary>A <c>dispensed</c> row handed out by an imported approved order: its batch is dispensed (quantity 0) with the order's allocation.</summary>
        DispensedForImportedOrder,
    }

    /// <summary>What an upstream stock row becomes here.</summary>
    /// <returns>
    /// The status and remarks of the batch, or a reason to skip it: <c>dispensed</c> units have
    /// left the shelf (dispensing here takes them off the batch's quantity), unless an imported
    /// order dispensed them: then the batch is imported and the order's dispensing takes them off.
    /// </returns>
    public static (StockStatus Status, string? Remarks, string? SkipReason) MapStock(UpStock up, StockOrderRole role = StockOrderRole.None)
    {
        if (up.Quantity < 0)
        {
            throw new MappingException($"negative quantity {up.Quantity}");
        }

        return up.StockStatus switch
        {
            "active" => (StockStatus.Active, up.Remarks, null),
            "discarded" => (StockStatus.Discarded, up.Remarks, null),
            "donated" => (StockStatus.Donated, up.Remarks, null),
            // Held by an order that is imported: an active batch whose units the order reserves.
            "reserved" when role == StockOrderRole.ReservedForImportedOrder => (StockStatus.Active, up.Remarks, null),
            // Still on the shelf, but held for an upstream order that is not imported. The units
            // become ordinary active stock here so pending orders can be re-entered.
            "reserved" => (
                StockStatus.Active,
                string.IsNullOrWhiteSpace(up.Remarks) ? ReservedRemark : $"{up.Remarks.Trim()} {ReservedRemark}",
                null
            ),
            "dispensed" when role == StockOrderRole.DispensedForImportedOrder => (StockStatus.Active, up.Remarks, null),
            "dispensed" => (StockStatus.Active, null, "dispensed upstream: the units are no longer on hand"),
            _ => throw new MappingException($"unknown stock status '{up.StockStatus}'"),
        };
    }

    public static Gender ParseGender(string value) =>
        value switch
        {
            "male" => Gender.Male,
            "female" => Gender.Female,
            _ => throw new MappingException($"unknown gender '{value}'"),
        };

    private static readonly Dictionary<string, DiagnosisCategory> Categories = BuildCategories();

    /// <summary>
    /// Upstream stores the category as free text (validated against the same 15 names at
    /// creation). Unknown text maps to Others, with the original text kept in the details.
    /// </summary>
    public static (DiagnosisCategory? Category, string Details) MapDiagnosis(string? category, string details)
    {
        if (string.IsNullOrWhiteSpace(category))
        {
            return (null, details);
        }

        return Categories.TryGetValue(category.Trim(), out var known)
            ? (known, details)
            : (DiagnosisCategory.Others, $"{details} (category: {category.Trim()})");
    }

    private static Dictionary<string, DiagnosisCategory> BuildCategories()
    {
        var map = new Dictionary<string, DiagnosisCategory>(StringComparer.OrdinalIgnoreCase);
        foreach (var field in typeof(DiagnosisCategory).GetFields(BindingFlags.Public | BindingFlags.Static))
        {
            var value = (DiagnosisCategory)field.GetValue(null)!;
            map[field.Name] = value;
            if (field.GetCustomAttribute<JsonStringEnumMemberNameAttribute>() is { } attr)
            {
                map[attr.Name] = value;
            }
        }

        return map;
    }

    public static decimal? Decimal(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed)
            ? parsed
            : throw new MappingException($"{field} '{value}' is not a number");
    }

    private static string Required(string? value, string field) =>
        string.IsNullOrWhiteSpace(value) ? throw new MappingException($"{field} is empty") : value;

    private static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
