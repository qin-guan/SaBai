namespace SaBai.API.Endpoints.ReferralRuns.Create.Post;

public sealed record Response(
    Guid Id,
    DateOnly Date,
    TimeOnly Time,
    bool IsAcceptingNewReferrals,
    int ReferralCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);
