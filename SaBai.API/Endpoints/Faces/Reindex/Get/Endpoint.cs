using FastEndpoints;
using SaBai.API.Auth;

namespace SaBai.API.Endpoints.Faces.Reindex.Get;

public sealed class Endpoint(FaceReindexJob job) : EndpointWithoutRequest<FaceReindexStatus>
{
    public override void Configure()
    {
        Get("/faces/reindex");
        Roles(StaffRoles.Admin);
        Summary(s =>
        {
            s.Summary = "Progress of the face re-index";
            s.Description =
                "The run in progress, or the result of the last one since the API started. "
                + "Lists up to 100 patients whose photo could not be enrolled, with the reason.";
        });
    }

    public override Task HandleAsync(CancellationToken ct) => Send.OkAsync(job.Status, ct);
}
