namespace SaBai.API.Endpoints.ReferralRuns.List.Get;

/// <param name="Date">Local date of the run (no time zone).</param>
/// <param name="Time">Local departure time of the run (no time zone).</param>
/// <param name="ReferralCount">How many referrals are scheduled on the run; a run with any cannot be deleted.</param>
public sealed record Response(
    Guid Id,
    DateOnly Date,
    TimeOnly Time,
    bool IsAcceptingNewReferrals,
    int ReferralCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);
