using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Dental.Attachments.Add.Post;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, AttachmentResponse>
{
    public override void Configure()
    {
        Post("/visits/{VisitId}/dental/attachments");
        Roles(StaffRoles.DentalWork);
        Summary(s =>
            s.Summary =
                "Attach an uploaded file of the visit's patient to the visit's dental consultation"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var visit = await db
            .Visits.AsNoTracking()
            .FirstOrNotFoundAsync(x => x.Id == req.VisitId, "Visit was not found.", ct);
        var dental = await db
            .DentalConsults.AsNoTracking()
            .FirstOrNotFoundAsync(
                x => x.VisitId == req.VisitId,
                "Dental consultation was not found. Save the consultation first.",
                ct
            );

        var file = await db
            .Files.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == req.FileId && !x.IsDeleted, ct);
        if (file is null)
        {
            throw new BadRequestException("Attachment file was not found.");
        }

        if (file.PatientId is not null && file.PatientId != visit.PatientId)
        {
            throw new BadRequestException("Attachment file belongs to a different patient.");
        }

        var attachment = await db
            .DentalAttachments.Include(x => x.File)
            .FirstOrDefaultAsync(
                x => x.DentalConsultId == dental.Id && x.FileId == file.Id,
                ct
            );
        if (attachment is not null)
        {
            await Send.OkAsync(AttachmentResponse.From(attachment), ct);
            return;
        }

        attachment = new DentalAttachment { DentalConsultId = dental.Id, FileId = file.Id };
        db.DentalAttachments.Add(attachment);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            throw new ConflictException("This file was attached by someone else. Reload and try again.");
        }

        attachment.File = await db.Files.AsNoTracking().FirstAsync(x => x.Id == file.Id, ct);
        await Send.ResponseAsync(
            AttachmentResponse.From(attachment),
            StatusCodes.Status201Created,
            ct
        );
    }

    private static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
