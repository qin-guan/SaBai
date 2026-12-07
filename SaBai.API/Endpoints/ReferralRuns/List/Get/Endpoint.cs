using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralRuns.List.Get;

public sealed class Endpoint(SharedReadCache cache, IServiceScopeFactory scopes)
    : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/referral-runs");
        Roles(StaffRoles.ReferralWork);
        Summary(s =>
            s.Summary = "List referral runs, active and inactive, in the order they leave"
        );
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "referral-runs",
                [typeof(ReferralRun), typeof(Referral)],
                scopes,
                (services, token) => ReadAsync(services.GetRequiredService<AppDbContext>(), token),
                ct
            ),
            ct
        );

    private static async Task<List<Response>> ReadAsync(AppDbContext db, CancellationToken ct)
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

        return runs;
    }
}
