namespace SaBai.API.Endpoints.ReferralRuns.CreateDay.Post;

/// <param name="Date">Local clinic day, <c>yyyy-MM-dd</c>. Not in the past.</param>
public sealed record Request(DateOnly Date);
