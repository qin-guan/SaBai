using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.ListDeleted.Get;

public sealed class Endpoint(AppDbContext db) : EndpointWithoutRequest<Response>
{
    public override void Configure()
    {
        Get("/patients/deleted");
        Roles(StaffRoles.RegistrationWork);
        Summary(s => s.Summary = "List deleted patients");
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var rows = await db
            .Patients.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(x => x.IsDeleted)
            .OrderByDescending(x => x.DeletedAt)
            .ThenBy(x => x.Id)
            .Select(x => new
            {
                x.Id,
                x.Name,
                x.Number,
                VillageCode = x.VillageCode != null ? x.VillageCode.Code : null,
                x.DeletedAt,
            })
            .ToListAsync(ct);
        await Send.OkAsync(
            new Response(
                rows.Select(x => new Item(
                        x.Id,
                        x.Name,
                        Patient.FormatDisplayId(x.VillageCode, x.Number),
                        x.VillageCode,
                        x.DeletedAt
                    ))
                    .ToList()
            ),
            ct
        );
    }
}
