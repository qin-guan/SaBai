namespace SaBai.API.Domain;

/// <summary>
/// The dental station's consultation for a visit: history, chief complaint, clinical
/// examination, diagnoses, treatment provided, referral and remarks. One per visit.
/// </summary>
public sealed class DentalConsult : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid VisitId { get; set; }

    public Visit Visit { get; set; } = null!;

    // 1. Dental history

    public YesNoUnknown? PreviousDentalVisit { get; set; }

    public YesNoUnknown? PreviousDentalTreatment { get; set; }

    public bool? Toothache { get; set; }

    public bool? Extraction { get; set; }

    public bool? DentalTrauma { get; set; }

    public bool? CurrentToothache { get; set; }

    public bool? ToothSensitivity { get; set; }

    public bool? BleedingGums { get; set; }

    public BrushingFrequency? BrushingFrequency { get; set; }

    public YesNoUnknown? FluorideToothpaste { get; set; }

    public SugarConsumption? SugarConsumption { get; set; }

    [PhiData]
    public string? OtherDentalHistory { get; set; }

    // 2. Chief complaint

    [PhiData]
    public string? ChiefComplaint { get; set; }

    // 3A. Extraoral examination

    public FacialSymmetry? FacialSymmetry { get; set; }

    public AbsentPresent? FacialSwelling { get; set; }

    public Lymphadenopathy? Lymphadenopathy { get; set; }

    public MouthOpening? MouthOpening { get; set; }

    // 3B. Intraoral examination

    public OralHygiene? OralHygiene { get; set; }

    public PlaqueLevel? Plaque { get; set; }

    public AbsentPresent? Calculus { get; set; }

    public GingivalCondition? GingivalCondition { get; set; }

    public CariesStatus? Caries { get; set; }

    public AbsentPresent? MissingTeeth { get; set; }

    public AbsentPresent? FracturedTeeth { get; set; }

    public AbsentPresent? MucosalLesions { get; set; }

    public Malocclusion? Malocclusion { get; set; }

    // 4. Diagnosis

    public List<string> Diagnoses { get; set; } = [];

    // 5. Treatment provided

    public bool? FluorideDone { get; set; }

    public DateOnly? FluorideDate { get; set; }

    public string? FluorideOperator { get; set; }

    public string? FluorideToothNumbers { get; set; }

    public bool? SealantDone { get; set; }

    public DateOnly? SealantDate { get; set; }

    public string? SealantOperator { get; set; }

    public string? SealantToothNumbers { get; set; }

    public bool? SdfDone { get; set; }

    public DateOnly? SdfDate { get; set; }

    public string? SdfOperator { get; set; }

    public string? SdfToothNumbers { get; set; }

    public bool? ScalingDone { get; set; }

    public DateOnly? ScalingDate { get; set; }

    public string? ScalingOperator { get; set; }

    public string? ScalingToothNumbers { get; set; }

    // 6. Referrals: not stored here. A dental referral is an ordinary Referral (Kind = Dental).

    /// <summary>The dental referrals made at this consultation (see <see cref="Referral.Kind"/>).</summary>
    public ICollection<Referral> Referrals { get; set; } = [];

    // 7. Remarks

    public string? Remarks { get; set; }

    // 8. Image

    /// <summary>An uploaded image for the consultation (stored like any other file).</summary>
    public Guid? ImageFileId { get; set; }

    public StoredFile? ImageFile { get; set; }

    /// <summary>Further files attached to the consultation (documents, X-rays), besides <see cref="ImageFile"/>.</summary>
    public ICollection<DentalAttachment> Attachments { get; set; } = [];

    public DateTimeOffset UpdatedAt { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    /// <summary>When the record was first saved; stamped by <c>AppDbContext</c>. Null for records from before it was tracked.</summary>
    public DateTimeOffset? RecordedAt { get; set; }
}

/// <summary>
/// Links a file (shared <c>Files</c> table) to a dental consultation, so a consultation can
/// hold several attached files. Removing the link does not delete the file.
/// </summary>
public sealed class DentalAttachment : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid DentalConsultId { get; set; }

    public DentalConsult DentalConsult { get; set; } = null!;

    public Guid FileId { get; set; }

    public StoredFile File { get; set; } = null!;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }
}

public enum YesNoUnknown
{
    Yes,
    No,
    Unknown,
}

/// <summary>
/// How often the patient brushes, per day (upstream #539, migration 0045). <see cref="TwiceADay"/> is SaBai's
/// own: upstream has no such option, so it is written there as "once a day". The last four values are the
/// options used before that change: still accepted from older clients (an offline form queued earlier) and
/// stored as today's daily option (see <see cref="BrushingFrequencies.Current"/>).
/// </summary>
public enum BrushingFrequency
{
    MoreThanTwiceADay,
    TwiceADay,
    OnceADay,
    LessThanOnceADay,
    Never,
    Once,
    Twice,
    ThreeOrMore,
    Occasionally,
}

public static class BrushingFrequencies
{
    /// <summary>
    /// The daily option for a value. The pre-0045 options map as upstream's migration did, except "twice",
    /// which keeps its meaning now that SaBai has a twice-a-day option (upstream made it "once a day").
    /// </summary>
    public static BrushingFrequency? Current(BrushingFrequency? value) =>
        value switch
        {
            BrushingFrequency.ThreeOrMore => BrushingFrequency.MoreThanTwiceADay,
            BrushingFrequency.Twice => BrushingFrequency.TwiceADay,
            BrushingFrequency.Once => BrushingFrequency.OnceADay,
            BrushingFrequency.Occasionally => BrushingFrequency.LessThanOnceADay,
            _ => value,
        };
}

public enum SugarConsumption
{
    Low,
    Moderate,
    High,
}

public enum AbsentPresent
{
    Absent,
    Present,
}

public enum FacialSymmetry
{
    Normal,
    Asymmetrical,
}

public enum Lymphadenopathy
{
    Absent,
    Present,
    NotAssessed,
}

public enum MouthOpening
{
    Normal,
    Limited,
}

public enum OralHygiene
{
    Good,
    Fair,
    Poor,
}

public enum PlaqueLevel
{
    None,
    Mild,
    Moderate,
    Heavy,
}

public enum GingivalCondition
{
    Healthy,
    Inflamed,
    Bleeding,
}

public enum CariesStatus
{
    Absent,
    NonCavitated,
    Cavitated,
}

public enum Malocclusion
{
    NotSuspected,
    Suspected,
}

/// <summary>
/// A dental referral's <see cref="Referral.ReferredFor"/> is free text like every referral's, while
/// upstream keeps an enum (<c>dental_referral_reason</c>) on its dental table. These helpers translate
/// between the two for the importer and the sync writer.
/// </summary>
public static class DentalReferralReason
{
    /// <summary>Upstream's <c>dental_referral_reason</c> labels.</summary>
    public static readonly IReadOnlyList<string> UpstreamLabels =
        ["restorative", "extraction", "perio", "other", "not referred"];

    /// <summary>
    /// <c>ReferredFor</c> of a referral imported from a dental row that has notes or a facility but no
    /// reason. The sync writer turns it back into an empty reason.
    /// </summary>
    public const string NoReason = "Dental referral";

    /// <summary>The referral's text for an upstream label (<c>"not referred"</c> becomes <c>"Not referred"</c>).</summary>
    public static string FromUpstream(string label) =>
        char.ToUpperInvariant(label[0]) + label[1..];

    /// <summary>
    /// The upstream enum label for a referral's text, or null when the text is not one of the labels
    /// (nor <see cref="NoReason"/>, which means "no reason"). Matching ignores case and surrounding space.
    /// </summary>
    public static string? ToUpstream(string referredFor) =>
        UpstreamLabels.FirstOrDefault(x => string.Equals(x, referredFor.Trim(), StringComparison.OrdinalIgnoreCase));
}
