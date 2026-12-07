using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.MedicationIngredients.List.Get;

public sealed class Endpoint(SharedReadCache cache, IServiceScopeFactory scopes)
    : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/medication-ingredients");
        Roles(StaffRoles.PharmacyWork);
        Summary(s => s.Summary = "List medication active ingredients");
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "medication-ingredients",
                [typeof(MedicationActiveIngredient)],
                scopes,
                (services, token) => ReadAsync(services.GetRequiredService<AppDbContext>(), token),
                ct
            ),
            ct
        );

    private static async Task<List<Response>> ReadAsync(AppDbContext db, CancellationToken ct)
    {
        var ingredients = await db
            .MedicationActiveIngredients.AsNoTracking()
            .OrderBy(x => x.Id)
            .Select(x => new Response(x.Id, x.Name, x.UnitOfMeasurement, x.FallBelow, x.Remarks))
            .ToListAsync(ct);

        return ingredients;
    }
}
