using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.UpdateDetails.Patch;

/// <summary>
/// The referral's own details, replaced as a unit: send all four, and an omitted or empty
/// optional one is cleared. The booth, party, money, run, state and outcome are left as they are.
/// </summary>
public sealed record Request
{
    public Guid Id { get; init; }

    /// <summary>What the patient is referred for (required, trimmed).</summary>
    public string ReferredFor { get; init; } = "";

    public string? ReferralNotes { get; init; }

    public ReferralPriority? Priority { get; init; }

    /// <summary>Max 255 characters; trimmed, blank clears it.</summary>
    public string? RecommendedFacility { get; init; }
}
