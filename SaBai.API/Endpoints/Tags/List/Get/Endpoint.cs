using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Tags.List.Get;

public sealed class Endpoint(SharedReads cache)
    : EndpointWithoutRequest<Response>
{
    public override void Configure()
    {
        Get("/tags");
        Roles(StaffRoles.PatientNavigationRead);
        Summary(s => s.Summary = "List all known freeform tags");
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "tags",
                [typeof(Tag)],
                ReadAsync,
                ct
            ),
            ct
        );

    private static async Task<Response> ReadAsync(AppDbContext db, CancellationToken ct)
    {
        var tags = await db
            .Tags.AsNoTracking()
            .OrderBy(x => x.Name)
            .Select(x => x.Name)
            .ToListAsync(ct);

        return new Response(tags);
    }
}
