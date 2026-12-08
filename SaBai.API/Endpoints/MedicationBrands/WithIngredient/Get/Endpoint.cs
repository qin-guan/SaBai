using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.MedicationBrands.WithIngredient.Get;

public sealed class Endpoint(SharedReads cache)
    : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/medication-brands/with-ingredient");
        Roles(StaffRoles.PharmacyWork);
        Summary(s => s.Summary = "List medication brands with ingredient names");
    }

    public override async Task HandleAsync(CancellationToken ct) =>
        await Send.OkAsync(
            await cache.GetOrReadAsync(
                "medication-brands/with-ingredient",
                [typeof(MedicationBrand), typeof(MedicationActiveIngredient)],
                ReadAsync,
                ct
            ),
            ct
        );

    private static async Task<List<Response>> ReadAsync(AppDbContext db, CancellationToken ct)
    {
        var brands = await db
            .MedicationBrands.AsNoTracking()
            .OrderBy(x => x.Id)
            .Select(x => new Response(x.Id, x.Name, x.ActiveIngredient.Name))
            .ToListAsync(ct);

        return brands;
    }
}
