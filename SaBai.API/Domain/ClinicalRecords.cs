using System.Linq.Expressions;

namespace SaBai.API.Domain;

public sealed class Vitals : ITrackedEntity
{
    /// <summary>
    /// Whether vitals were actually taken: the record holds at least one measurement. Registering a child with
    /// child-health or puberty answers opens an empty record to hang them on (they are stored under it), which is
    /// not vitals taken. The station queue and the analytics count only measured records.
    /// </summary>
    public static readonly Expression<Func<Vitals, bool>> HasMeasurement = x =>
        x.Height != null
        || x.Weight != null
        || x.Temperature != null
        || x.Systolic != null
        || x.Diastolic != null
        || x.HeartRate != null
        || x.HemocueCount != null
        || x.DiabetesMellitus != null
        || x.UrineTest != null
        || x.BloodGlucoseNonFasting != null
        || x.BloodGlucoseFasting != null
        || x.Hba1c != null
        || x.Others != null;

    /// <summary>When the record was first saved; stamped by <c>AppDbContext</c>. Null for records from before it was tracked.</summary>
    public DateTimeOffset? RecordedAt { get; set; }

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public Guid VisitId { get; set; }

    public Visit Visit { get; set; } = null!;

    public decimal? Height { get; set; }

    public decimal? Weight { get; set; }

    public decimal? Temperature { get; set; }

    public int? Systolic { get; set; }

    public int? Diastolic { get; set; }

    public int? HeartRate { get; set; }

    public decimal? HemocueCount { get; set; }

    public bool? DiabetesMellitus { get; set; }

    public string? UrineTest { get; set; }

    public decimal? BloodGlucoseNonFasting { get; set; }

    public decimal? BloodGlucoseFasting { get; set; }

    public decimal? Hba1c { get; set; }

    [PhiData]
    public string? Others { get; set; }

    public PubertyAssessment? Puberty { get; set; }

    public ChildVitals? ChildVitals { get; set; }
}

public sealed class Eyesight : ITrackedEntity
{
    /// <summary>When the record was first saved; stamped by <c>AppDbContext</c>. Null for records from before it was tracked.</summary>
    public DateTimeOffset? RecordedAt { get; set; }

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public Guid VisitId { get; set; }

    public Visit Visit { get; set; } = null!;

    public string? LeftEyeDegree { get; set; }

    public string? RightEyeDegree { get; set; }

    public string? LeftEyePinhole { get; set; }

    public string? RightEyePinhole { get; set; }

    /// <summary>Visual acuity with the fitted glasses on (upstream #532).</summary>
    public string? LeftEyeDegreeAfterGlasses { get; set; }

    /// <summary>Visual acuity with the fitted glasses on (upstream #532).</summary>
    public string? RightEyeDegreeAfterGlasses { get; set; }

    // The counting-fingers, hand-movement and light checks, answered one by one for each acuity reading
    // (upstream #545): yes, no, or not checked (null). Plain columns; upstream keeps them as jsonb.

    public bool? RightEyeCountsFingers { get; set; }

    public bool? RightEyeSeesHandMovement { get; set; }

    public bool? RightEyePerceivesLight { get; set; }

    public bool? LeftEyeCountsFingers { get; set; }

    public bool? LeftEyeSeesHandMovement { get; set; }

    public bool? LeftEyePerceivesLight { get; set; }

    public bool? RightEyeAfterGlassesCountsFingers { get; set; }

    public bool? RightEyeAfterGlassesSeesHandMovement { get; set; }

    public bool? RightEyeAfterGlassesPerceivesLight { get; set; }

    public bool? LeftEyeAfterGlassesCountsFingers { get; set; }

    public bool? LeftEyeAfterGlassesSeesHandMovement { get; set; }

    public bool? LeftEyeAfterGlassesPerceivesLight { get; set; }

    /// <summary>
    /// The low-vision checks above as one object per acuity reading (null when none was checked), the shape
    /// the API and upstream use. Not mapped: reading and setting it go through the columns.
    /// </summary>
    public LowVisionResults? LowVisionResults
    {
        get
        {
            var results = new LowVisionResults
            {
                RightEyeDegree = Answers(RightEyeCountsFingers, RightEyeSeesHandMovement, RightEyePerceivesLight),
                LeftEyeDegree = Answers(LeftEyeCountsFingers, LeftEyeSeesHandMovement, LeftEyePerceivesLight),
                RightEyeDegreeAfterGlasses = Answers(
                    RightEyeAfterGlassesCountsFingers, RightEyeAfterGlassesSeesHandMovement, RightEyeAfterGlassesPerceivesLight),
                LeftEyeDegreeAfterGlasses = Answers(
                    LeftEyeAfterGlassesCountsFingers, LeftEyeAfterGlassesSeesHandMovement, LeftEyeAfterGlassesPerceivesLight),
            };
            return results.IsEmpty ? null : results;
        }
        set
        {
            (RightEyeCountsFingers, RightEyeSeesHandMovement, RightEyePerceivesLight) = Columns(value?.RightEyeDegree);
            (LeftEyeCountsFingers, LeftEyeSeesHandMovement, LeftEyePerceivesLight) = Columns(value?.LeftEyeDegree);
            (RightEyeAfterGlassesCountsFingers, RightEyeAfterGlassesSeesHandMovement, RightEyeAfterGlassesPerceivesLight) =
                Columns(value?.RightEyeDegreeAfterGlasses);
            (LeftEyeAfterGlassesCountsFingers, LeftEyeAfterGlassesSeesHandMovement, LeftEyeAfterGlassesPerceivesLight) =
                Columns(value?.LeftEyeDegreeAfterGlasses);
        }
    }

    private static LowVisionAnswers? Answers(bool? fingers, bool? hand, bool? light) =>
        fingers is null && hand is null && light is null ? null : new LowVisionAnswers { Fingers = fingers, Hand = hand, Light = light };

    private static (bool?, bool?, bool?) Columns(LowVisionAnswers? answers) =>
        (answers?.Fingers, answers?.Hand, answers?.Light);

    public string? LeftAstigmatism { get; set; }

    public string? RightAstigmatism { get; set; }

    [PhiData]
    public string? Comments { get; set; }

    public string? LeftPrescribedGlassesDegree { get; set; }

    public string? RightPrescribedGlassesDegree { get; set; }
}

public sealed class PubertyAssessment : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public Guid VitalsId { get; set; }

    public Vitals Vitals { get; set; } = null!;

    public bool? Pubarche { get; set; }

    public int? PubarcheAge { get; set; }

    public bool? Thelarche { get; set; }

    public int? ThelarcheAge { get; set; }

    public bool? Menarche { get; set; }

    public int? MenarcheAge { get; set; }

    public bool? VoiceChange { get; set; }

    public int? VoiceChangeAge { get; set; }

    public bool? TesticularGrowth { get; set; }

    public int? TesticularGrowthAge { get; set; }

    [PhiData]
    public string? AdditionalNotes { get; set; }
}

public sealed class ChildVitals : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public Guid VitalsId { get; set; }

    public Vitals Vitals { get; set; } = null!;

    public string? GrossMotor { get; set; }

    public string? RedReflex { get; set; }

    public string? Scoliosis { get; set; }

    public bool? Pallor { get; set; }

    public string? OralCavity { get; set; }

    public string? Heart { get; set; }

    public string? Abdomen { get; set; }

    public string? Lungs { get; set; }

    public string? HernialOrifices { get; set; }
}
