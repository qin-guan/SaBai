namespace SaBai.API.Domain;

public sealed class Consult : ITrackedEntity
{
    public static readonly TimeSpan EditWindow = TimeSpan.FromHours(24);

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public DateTimeOffset Date { get; set; }

    [PhiData]
    public string? PastMedicalHistory { get; set; }

    [PhiData]
    public string? Consultation { get; set; }

    [PhiData]
    public string? TreatmentPlan { get; set; }

    public string? ReferredFor { get; set; }

    /// <summary>Short one-line summary of the referral (max 255), stored trimmed; blank is null.</summary>
    public string? ReferralSummary { get; set; }

    [PhiData]
    public string? ReferralNotes { get; set; }

    [PhiData]
    public string? Remarks { get; set; }

    public Guid DoctorId { get; set; }

    public StaffUser Doctor { get; set; } = null!;

    public Guid VisitId { get; set; }

    public Visit Visit { get; set; } = null!;

    public ICollection<Diagnosis> Diagnoses { get; set; } = [];

    public ICollection<Referral> Referrals { get; set; } = [];

    public ICollection<Order> Orders { get; set; } = [];

    public bool IsEditLocked(DateTimeOffset now) => now - Date > EditWindow;

    /// <summary>
    /// Whether a consult's <see cref="ReferredFor"/> names a referral: not blank and not the form's
    /// "Not Referred" choice (which older clients and imports may have stored).
    /// </summary>
    public static bool IsReferred(string? referredFor) =>
        !string.IsNullOrWhiteSpace(referredFor)
        && !string.Equals(referredFor.Trim(), "Not Referred", StringComparison.OrdinalIgnoreCase);
}

public sealed class Diagnosis : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    [PhiData]
    public required string Details { get; set; }

    public DiagnosisCategory? Category { get; set; }

    /// <summary>Optional standard terminology URI (e.g. http://hl7.org/fhir/sid/icd-10 or http://snomed.info/sct).</summary>
    public string? CodingSystem { get; set; }

    /// <summary>Optional standard code within <see cref="CodingSystem"/>.</summary>
    public string? Code { get; set; }

    /// <summary>Optional preferred term for <see cref="Code"/>.</summary>
    public string? CodeDisplay { get; set; }

    public Guid ConsultId { get; set; }

    public Consult Consult { get; set; } = null!;
}

public sealed class ReferralPartner : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    public string? Remarks { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public ICollection<Referral> Referrals { get; set; } = [];
}

public sealed class Referral : ITrackedEntity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public required string ReferredFor { get; set; }

    /// <summary>Short one-line summary of the referral (max 255), stored trimmed; blank is null.</summary>
    public string? ReferralSummary { get; set; }

    [PhiData]
    public string? ReferralNotes { get; set; }

    public ReferralState ReferralState { get; set; } = ReferralState.New;

    [PhiData]
    public string? ReferralOutcome { get; set; }

    /// <summary>Medical referrals come from a doctor's consult, dental ones from the dental consult.</summary>
    public ReferralKind Kind { get; set; } = ReferralKind.Medical;

    /// <summary>
    /// The visit the referral was made at, for every kind: patient, village and date of every
    /// referral read come from here, never from the consult.
    /// </summary>
    public Guid VisitId { get; set; }

    public Visit Visit { get; set; } = null!;

    /// <summary>Set for a <see cref="ReferralKind.Medical"/> referral, null for a dental one.</summary>
    public Guid? ConsultId { get; set; }

    public Consult? Consult { get; set; }

    /// <summary>Set for a <see cref="ReferralKind.Dental"/> referral, null for a medical one.</summary>
    public Guid? DentalConsultId { get; set; }

    public DentalConsult? DentalConsult { get; set; }

    /// <summary>How soon the patient should be seen (optional, any kind; dental referrals use it most).</summary>
    public ReferralPriority? Priority { get; set; }

    /// <summary>Facility the patient is recommended to go to (optional, max 255, any kind).</summary>
    public string? RecommendedFacility { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    // Referral booth section
    public Guid? ReferredToId { get; set; }

    public ReferralPartner? ReferredTo { get; set; }

    public Guid? MemberInChargeId { get; set; }

    public StaffUser? MemberInCharge { get; set; }

    public GuardiansContacted? GuardiansContacted { get; set; }

    public ReferralServiceClass? ClassOfService { get; set; }

    public string? DescriptionOfService { get; set; }

    public string? PatientSummaryFromScreening { get; set; }

    public string? RemarksAtBooth { get; set; }

    /// <summary>The bus run the patient goes out on; null until scheduled.</summary>
    public Guid? ReferralRunId { get; set; }

    public ReferralRun? ReferralRun { get; set; }

    // Referral party section
    public Guid? MemberOnRunId { get; set; }

    public StaffUser? MemberOnRun { get; set; }

    public bool PresentAtReferralParty { get; set; }

    public string? ReferralPartyResults { get; set; }

    public bool FollowUp { get; set; }

    public bool DoctorsUpdated { get; set; }

    // Money section
    public decimal? AmountPaidUsd { get; set; }

    public int? AmountPaidRiels { get; set; }

    public Guid? MemberWhoPaidId { get; set; }

    public StaffUser? MemberWhoPaid { get; set; }
}

/// <summary>
/// One bus run taking referred patients out to referral partners, at a set date and time
/// during a clinic trip (for example 9am and 1pm on each clinic day). Date and time are plain
/// local values with no time zone. Turn <see cref="IsAcceptingNewReferrals"/> off for past
/// runs instead of deleting them: a run that still has referrals cannot be deleted.
/// </summary>
public sealed class ReferralRun : ITrackedEntity
{
    /// <summary>Times a run leaves on each clinic day when a day is added; runs can be edited afterwards.</summary>
    public static readonly TimeOnly[] DefaultTimes = [new(9, 0), new(13, 0)];

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateOnly Date { get; set; }

    public TimeOnly Time { get; set; }

    public bool IsAcceptingNewReferrals { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public ICollection<Referral> Referrals { get; set; } = [];
}
