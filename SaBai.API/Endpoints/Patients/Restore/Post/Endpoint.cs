using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Patients.Restore.Post;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Post("/patients/{Id}/restore");
        Roles(StaffRoles.RegistrationWork);
        Summary(s => s.Summary = "Restore a deleted patient");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var patient = await db
            .Patients.IgnoreQueryFilters()
            .FirstOrNotFoundAsync(x => x.Id == req.Id, "Patient was not found.", ct);
        if (patient.IsDeleted)
        {
            patient.IsDeleted = false;
            patient.DeletedAt = null;
            await db.SaveChangesAsync(ct);
        }

        await Send.NoContentAsync(ct);
    }
}
