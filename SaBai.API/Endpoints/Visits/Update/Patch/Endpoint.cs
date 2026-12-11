using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Visits.Update.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Patch("/visits/{Id}");
        Roles(StaffRoles.RegistrationWork);
        Summary(s => s.Summary = "Update a visit");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var visit = await db.Visits.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Visit was not found.",
            ct
        );

        if (req.PatientId is Guid patientId)
        {
            await db
                .Patients.AsNoTracking()
                .FirstOrNotFoundAsync(x => x.Id == patientId, "Patient was not found.", ct);
            visit.PatientId = patientId;
        }

        if (req.VillageCodeId is Guid villageCodeId)
        {
            await db
                .VillageCodes.AsNoTracking()
                .FirstOrNotFoundAsync(
                    x => x.Id == villageCodeId,
                    "Village code was not found.",
                    ct
                );
            visit.VillageCodeId = villageCodeId;
        }

        if (req.Date is DateTimeOffset date)
        {
            visit.Date = date;
        }

        if (req.Status is not null)
        {
            var status = req.Status.Trim();
            if (
                visit.IsAbandoned
                && !string.Equals(status, Visit.AbandonedStatus, StringComparison.OrdinalIgnoreCase)
            )
            {
                // Abandoning is final: the patient's return starts a new visit.
                visit.EnsureNotAbandoned();
            }

            visit.Status = string.Equals(status, Visit.AbandonedStatus, StringComparison.OrdinalIgnoreCase)
                ? Visit.AbandonedStatus
                : status;
        }

        await db.SaveChangesAsync(ct);

        var response = await db
            .Visits.AsNoTracking()
            .Where(x => x.Id == visit.Id)
            .Select(x => new Response(
                x.Id,
                x.Date,
                x.PatientId,
                x.Patient.Name,
                x.VillageCodeId,
                x.VillageCode.Code,
                x.VillageCode.Name,
                x.VillageCode.ColorHex,
                x.Status,
                x.RegistrationRemarks
            ))
            .FirstAsync(ct);

        await Send.OkAsync(response, ct);
    }
}
