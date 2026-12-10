using Amazon.S3;
using Amazon.S3.Model;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Broadcasts.Attachments.Content.Get;

public sealed class Endpoint(AppDbContext db, IAmazonS3 s3, RustFsSettings storage)
    : Endpoint<Request>
{
    public override void Configure()
    {
        Get("/broadcasts/{Id}/attachments/{AttachmentId}/content");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "Download a file or image sent with a broadcast");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var attachment = await db
            .BroadcastAttachments.AsNoTracking()
            .FirstOrNotFoundAsync(
                x => x.Id == req.AttachmentId && x.BroadcastId == req.Id,
                "Attachment was not found.",
                ct
            );

        // The browser already has this file (content never changes under its stored name):
        // no read from storage, no body.
        if (StoredObjectCaching.IsNotModified(HttpContext, attachment.StoredFileName))
        {
            await Send.ResultAsync(Results.StatusCode(StatusCodes.Status304NotModified));
            return;
        }

        try
        {
            using var obj = await s3.GetObjectAsync(
                new GetObjectRequest { BucketName = storage.Bucket, Key = attachment.StoredFileName },
                ct
            );

            // Served as an attachment with the type found on upload, never one taken from the
            // client, under a policy that keeps the content from running in the app's origin.
            HttpContext.Response.Headers.ContentSecurityPolicy =
                FileSignatures.DownloadContentSecurityPolicy;
            await Send.StreamAsync(
                obj.ResponseStream,
                FileSignatures.DownloadName(attachment.FileName, attachment.ContentType, "file"),
                attachment.SizeBytes,
                attachment.ContentType,
                cancellation: ct
            );
        }
        catch (AmazonS3Exception exception)
            when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            throw new NotFoundException("Attachment content was not found.");
        }
    }
}
