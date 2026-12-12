using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.ClinicSettings.Get;

public sealed class Endpoint(AppDbContext db) : EndpointWithoutRequest<Response>
{
    public override void Configure()
    {
        Get("/clinic-settings");
        Roles(StaffRoles.PatientOverview);
        Summary(s =>
        {
            s.Summary = "Get clinic-wide settings";
            s.Description =
                "When fixedVillageEnabled is true, new registrations and visits are recorded "
                + "against the fixed village and clients should not offer a village choice.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        await Send.OkAsync(await LoadAsync(db, ct), ct);
    }

    internal static async Task<Response> LoadAsync(AppDbContext db, CancellationToken ct)
    {
        var settings = await db
            .ClinicSettings.AsNoTracking()
            .Select(x => new Response(
                x.FixedVillageEnabled,
                x.FixedVillageCodeId,
                x.FixedVillageCode!.Code,
                x.FixedVillageCode.Name,
                x.FixedVillageCode.ColorHex
            ))
            .FirstOrDefaultAsync(ct);
        return settings ?? new Response(false, null, null, null, null);
    }
}
