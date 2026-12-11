using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.Create.Post;

/// <summary>
/// Referral to open. Give <c>consultId</c> for a medical referral (from a doctor's consult) or
/// <c>dentalConsultId</c> for a dental one, never both. State starts as new.
/// </summary>
public sealed record Request
{
    /// <summary>Id for the new record, chosen by the client; generated when omitted. Resending a create with the same id returns the existing record.</summary>
    public Guid? Id { get; init; }

    /// <summary>
    /// The doctor's consult a medical referral is made from: a new one or one saved earlier. Needs the
    /// referral roles. When the consult was saved as not referred, its referred-for, summary and notes are
    /// set from this referral.
    /// </summary>
    public Guid? ConsultId { get; init; }

    /// <summary>The visit's dental consult a dental referral is made from. Needs the dental roles.</summary>
    public Guid? DentalConsultId { get; init; }

    public string ReferredFor { get; init; } = "";

    /// <summary>Short one-line summary (max 255 characters); trimmed, and blank is stored as null.</summary>
    public string? ReferralSummary { get; init; }

    public string? ReferralNotes { get; init; }

    /// <summary>Bus run to schedule the referral on. Must exist and be accepting new referrals.</summary>
    public Guid? ReferralRunId { get; init; }

    /// <summary>How soon the patient should be seen (optional; any kind).</summary>
    public ReferralPriority? Priority { get; init; }

    /// <summary>Facility recommended for the patient (max 255 characters; optional; any kind). Trimmed, blank is null.</summary>
    public string? RecommendedFacility { get; init; }
}
