using FastEndpoints;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Faces.Reindex.Post;

public sealed class Endpoint(FaceReindexJob job, AuditTrail audit)
    : EndpointWithoutRequest<FaceReindexStatus>
{
    public override void Configure()
    {
        Post("/faces/reindex");
        Roles(StaffRoles.Admin);
        Summary(s =>
        {
            s.Summary = "Re-index patient faces from the stored photos";
            s.Description =
                "Starts a background run that enrols, in face search, every patient who has a stored photo "
                + "and current biometric consent but no enrolled face (for example after an import that could "
                + "not reach Qdrant, or after the face store was emptied). Patients already enrolled are left "
                + "alone, so it is safe to repeat. Answers at once with the run's status; poll `GET /faces/reindex` "
                + "for progress. When a run is already going, that run's status is returned and no new one starts.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        if (job.TryStart(User.UserName()))
        {
            await audit.RecordAsync(
                AuditAction.Updated,
                details: "Started a re-index of patient faces from the stored photos.",
                entityType: "FaceIndex",
                ct: ct
            );
        }

        await Send.ResponseAsync(job.Status, StatusCodes.Status202Accepted, ct);
    }
}
