using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Dental.Attachments.List.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, List<AttachmentResponse>>
{
    public override void Configure()
    {
        Get("/visits/{VisitId}/dental/attachments");
        Roles(StaffRoles.DentalRead);
        Summary(s =>
            s.Summary =
                "List the files attached to a visit's dental consultation, newest first. Deleted files are left out"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var dental = await db
            .DentalConsults.AsNoTracking()
            .FirstOrNotFoundAsync(
                x => x.VisitId == req.VisitId,
                "Dental consultation was not found.",
                ct
            );

        var attachments = await db
            .DentalAttachments.AsNoTracking()
            .Include(x => x.File)
            .Where(x => x.DentalConsultId == dental.Id && !x.File.IsDeleted)
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .ToListAsync(ct);

        await Send.OkAsync([.. attachments.Select(AttachmentResponse.From)], ct);
    }
}
