namespace SaBai.API.Endpoints.ReferralRuns.Update.Put;

/// <summary>Every field is sent on save. A run may keep its past date, but cannot be moved to one.</summary>
public sealed record Request(
    Guid Id,
    DateOnly Date,
    TimeOnly Time,
    bool IsAcceptingNewReferrals
);
