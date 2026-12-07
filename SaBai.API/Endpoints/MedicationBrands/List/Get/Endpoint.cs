using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.MedicationBrands.List.Get;

public sealed class Endpoint(SharedReadCache cache, IServiceScopeFactory scopes)
    : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/medication-brands");
        Roles(StaffRoles.PharmacyWork);
        Summary(s => s.Summary = "List medication brands");
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "medication-brands",
                [typeof(MedicationBrand)],
                scopes,
                (services, token) => ReadAsync(services.GetRequiredService<AppDbContext>(), token),
                ct
            ),
            ct
        );

    private static async Task<List<Response>> ReadAsync(AppDbContext db, CancellationToken ct)
    {
        var brands = await db
            .MedicationBrands.AsNoTracking()
            .OrderBy(x => x.Id)
            .Select(x => new Response(x.Id, x.Name, x.ActiveIngredientId, x.Remarks))
            .ToListAsync(ct);

        return brands;
    }
}
