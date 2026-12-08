using FastEndpoints;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Eyesight.UpdateByVisit.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Patch("/visits/{VisitId}/eyesight");
        Roles(StaffRoles.OptometryWork);
        Summary(s => s.Summary = "Update eyesight for a visit");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var entity = await db.Eyesights.FirstOrNotFoundAsync(
            x => x.VisitId == req.VisitId,
            "Eyesight was not found.",
            ct
        );

        EyesightRules.Apply(
            entity,
            new AcuityReadings(req.LeftEyeDegree, req.RightEyeDegree, req.LeftEyeDegreeAfterGlasses, req.RightEyeDegreeAfterGlasses),
            req.LowVisionResults
        );

        if (req.LeftEyePinhole is not null)
        {
            entity.LeftEyePinhole = EyesightRules.NormalizePinhole(req.LeftEyePinhole);
        }

        if (req.RightEyePinhole is not null)
        {
            entity.RightEyePinhole = EyesightRules.NormalizePinhole(req.RightEyePinhole);
        }

        if (req.LeftAstigmatism is not null)
        {
            entity.LeftAstigmatism = FreeText.Normalize(req.LeftAstigmatism);
        }

        if (req.RightAstigmatism is not null)
        {
            entity.RightAstigmatism = FreeText.Normalize(req.RightAstigmatism);
        }

        if (req.Comments is not null)
        {
            entity.Comments = FreeText.Normalize(req.Comments);
        }

        if (req.LeftPrescribedGlassesDegree is not null)
        {
            entity.LeftPrescribedGlassesDegree = FreeText.Normalize(
                req.LeftPrescribedGlassesDegree
            );
        }

        if (req.RightPrescribedGlassesDegree is not null)
        {
            entity.RightPrescribedGlassesDegree = FreeText.Normalize(
                req.RightPrescribedGlassesDegree
            );
        }

        await db.SaveChangesAsync(ct);
        await Send.OkAsync(Response.From(entity), ct);
    }
}
