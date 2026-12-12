using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.VillageCodes.Delete.Delete;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Delete("/village-codes/{Id}");
        Roles(StaffRoles.RegistrationWork);
        Summary(s => s.Summary = "Delete a village code");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var village = await db.VillageCodes.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Village code was not found.",
            ct
        );
        if (await db.Visits.AnyAsync(x => x.VillageCodeId == village.Id, ct))
        {
            throw new ConflictException("A visit still references this village code.");
        }

        if (await db.ClinicSettings.AnyAsync(x => x.FixedVillageCodeId == village.Id, ct))
        {
            throw new ConflictException("This village is set as the site-wide village.");
        }

        db.VillageCodes.Remove(village);
        await db.SaveChangesAsync(ct);
        await Send.NoContentAsync(ct);
    }
}
