namespace SaBai.API.Domain;

public sealed class Visit : ITrackedEntity
{
    public const string StartedStatus = "started";

    /// <summary>
    /// The patient left before every station saw them and staff closed the visit. It no longer counts in
    /// any station's queue and is final: it cannot be reopened or recorded into, a return starts a new visit.
    /// </summary>
    public const string AbandonedStatus = "abandoned";

    public bool IsAbandoned =>
        string.Equals(Status, AbandonedStatus, StringComparison.OrdinalIgnoreCase);

    /// <summary>Throws when the visit was abandoned, as records cannot be added to one.</summary>
    public void EnsureNotAbandoned()
    {
        if (IsAbandoned)
        {
            throw new ConflictException(
                "This visit was marked abandoned and cannot be resumed. Start a new visit for the patient."
            );
        }
    }

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? UpdatedByUserId { get; set; }

    public Guid PatientId { get; set; }

    public Patient Patient { get; set; } = null!;

    public Guid VillageCodeId { get; set; }

    public VillageCode VillageCode { get; set; } = null!;

    public DateTimeOffset Date { get; set; }

    public string Status { get; set; } = StartedStatus;

    /// <summary>Free-text notes captured at registration or check-in; null when none.</summary>
    public string? RegistrationRemarks { get; set; }

    public Vitals? Vitals { get; set; }

    public Eyesight? Eyesight { get; set; }

    public DentalConsult? DentalConsult { get; set; }

    public ICollection<Consult> Consults { get; set; } = [];

    /// <summary>Every referral made at this visit, medical and dental.</summary>
    public ICollection<Referral> Referrals { get; set; } = [];
}

/// <summary>Rules for <see cref="Visit.RegistrationRemarks"/>.</summary>
public static class VisitRemarks
{
    /// <summary>API cap on the trimmed text; the database column itself is unbounded.</summary>
    public const int MaxLength = 2000;

    /// <summary>Trims the text; blank or whitespace becomes null.</summary>
    public static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public static bool IsWithinLimit(string? value) =>
        value is null || value.Trim().Length <= MaxLength;
}
