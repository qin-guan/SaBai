using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.ReferralRuns.List.Get;

public sealed class Endpoint(AppDbContext db) : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/referral-runs");
        Roles(StaffRoles.ReferralWork);
        Summary(s =>
            s.Summary = "List referral runs, active and inactive, in the order they leave"
        );
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var runs = await db
            .ReferralRuns.AsNoTracking()
            .OrderBy(x => x.Date)
            .ThenBy(x => x.Time)
            .ThenBy(x => x.Id)
            .Select(x => new Response(
                x.Id,
                x.Date,
                x.Time,
                x.IsAcceptingNewReferrals,
                x.Referrals.Count,
                x.CreatedAt,
                x.UpdatedAt
            ))
            .ToListAsync(ct);

        await Send.OkAsync(runs, ct);
    }
}
