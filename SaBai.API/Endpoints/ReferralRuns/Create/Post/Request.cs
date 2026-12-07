namespace SaBai.API.Endpoints.ReferralRuns.Create.Post;

/// <param name="Date">Local date of the run, <c>yyyy-MM-dd</c>. Not in the past.</param>
/// <param name="Time">Local departure time, <c>HH:mm</c> or <c>HH:mm:ss</c>.</param>
/// <param name="Id">Id for the new run, chosen by the client; generated when omitted. Resending a create with the same id returns the existing run.</param>
public sealed record Request(
    DateOnly Date,
    TimeOnly Time,
    bool IsAcceptingNewReferrals = true,
    Guid? Id = null
);
