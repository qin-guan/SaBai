namespace SaBai.API.Endpoints.ReferralRuns.Update.Put;

public sealed record Response(
    Guid Id,
    DateOnly Date,
    TimeOnly Time,
    bool IsAcceptingNewReferrals,
    int ReferralCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);
