using FastEndpoints;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Patients.Delete.Delete;

/// <summary>
/// Soft delete: the patient is flagged and hidden everywhere (with their visits), but nothing is
/// erased (records, photo and faces stay), so <c>POST /patients/{id}/restore</c> brings it all back.
/// </summary>
public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Delete("/patients/{Id}");
        Roles(StaffRoles.RegistrationWork);
        Summary(s => s.Summary = "Delete a patient (soft delete: can be restored)");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var patient = await db.Patients.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Patient was not found.",
            ct
        );
        patient.IsDeleted = true;
        patient.DeletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await Send.NoContentAsync(ct);
    }
}
