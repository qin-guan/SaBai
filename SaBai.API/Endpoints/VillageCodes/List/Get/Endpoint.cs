using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.VillageCodes.List.Get;

public sealed class Endpoint(SharedReadCache cache, IServiceScopeFactory scopes)
    : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/village-codes");
        Roles(StaffRoles.PatientOverview);
        Summary(s => s.Summary = "List village codes");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                req.IncludeHidden ? "village-codes/all" : "village-codes",
                [typeof(VillageCode)],
                scopes,
                (services, token) =>
                    ReadAsync(services.GetRequiredService<AppDbContext>(), req.IncludeHidden, token),
                ct
            ),
            ct
        );

    private static async Task<Response> ReadAsync(AppDbContext db, bool includeHidden, CancellationToken ct)
    {
        var query = db.VillageCodes.AsNoTracking().AsQueryable();
        if (!includeHidden)
        {
            query = query.Where(x => x.IsVisible);
        }

        var codes = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Select(x => new Item(
                x.Id,
                x.Code,
                x.Name,
                x.ColorHex,
                x.IsVisible,
                x.CreatedAt,
                x.UpdatedAt
            ))
            .ToListAsync(ct);

        return new Response(codes);
    }
}
