using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Dental.Attachments.Remove.Delete;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Delete("/visits/{VisitId}/dental/attachments/{FileId}");
        Roles(StaffRoles.DentalWork);
        Summary(s =>
            s.Summary =
                "Detach a file from a visit's dental consultation. The file itself is kept (delete it with DELETE /files/{id})"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var attachment = await db
            .DentalAttachments.Where(x => x.DentalConsult.VisitId == req.VisitId)
            .FirstOrNotFoundAsync(x => x.FileId == req.FileId, "Attachment was not found.", ct);

        db.DentalAttachments.Remove(attachment);
        await db.SaveChangesAsync(ct);
        await Send.NoContentAsync(ct);
    }
}
