using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralPartners.List.Get;

public sealed class Endpoint(SharedReadCache cache, IServiceScopeFactory scopes)
    : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/referral-partners");
        Roles(StaffRoles.PatientNavigation);
        Summary(s => s.Summary = "List referral partners, ordered by name");
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "referral-partners",
                [typeof(ReferralPartner)],
                scopes,
                (services, token) => ReadAsync(services.GetRequiredService<AppDbContext>(), token),
                ct
            ),
            ct
        );

    private static async Task<List<Response>> ReadAsync(AppDbContext db, CancellationToken ct)
    {
        var partners = await db
            .ReferralPartners.AsNoTracking()
            .OrderBy(x => x.Name)
            .Select(x => new Response(
                x.Id,
                x.Name,
                x.Remarks,
                x.IsActive,
                x.CreatedAt,
                x.UpdatedAt
            ))
            .ToListAsync(ct);

        return partners;
    }
}
