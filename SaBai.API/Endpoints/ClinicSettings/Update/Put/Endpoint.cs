using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using Settings = SaBai.API.Domain.ClinicSettings;
using GetEndpoint = SaBai.API.Endpoints.ClinicSettings.Get.Endpoint;

namespace SaBai.API.Endpoints.ClinicSettings.Update.Put;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Get.Response>
{
    public override void Configure()
    {
        Put("/clinic-settings");
        Roles(StaffRoles.Admin);
        Summary(s =>
        {
            s.Summary = "Update clinic-wide settings";
            s.Description =
                "Turning fixedVillageEnabled on requires a village; it then applies to every "
                + "new registration and visit. Turning it off restores free choice and keeps the village.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        if (req.FixedVillageCodeId is { } villageId)
        {
            var village = await db
                .VillageCodes.AsNoTracking()
                .FirstOrNotFoundAsync(x => x.Id == villageId, "Village code was not found.", ct);
            if (req.FixedVillageEnabled && !village.IsVisible)
            {
                throw new BadRequestException("A hidden village cannot be used for every registration.");
            }
        }

        var settings = await db.ClinicSettings.FirstOrDefaultAsync(ct);
        if (settings is null)
        {
            settings = new Settings();
            db.ClinicSettings.Add(settings);
        }

        settings.FixedVillageEnabled = req.FixedVillageEnabled;
        if (req.FixedVillageCodeId is not null)
        {
            settings.FixedVillageCodeId = req.FixedVillageCodeId;
        }

        await db.SaveChangesAsync(ct);
        await Send.OkAsync(await GetEndpoint.LoadAsync(db, ct), ct);
    }
}
