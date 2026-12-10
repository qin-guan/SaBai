using Amazon.S3;
using Amazon.S3.Model;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Broadcasts.Attachments.Add.Post;

public sealed class Endpoint(AppDbContext db, IAmazonS3 s3, RustFsSettings storage)
    : Endpoint<Request, List<AttachmentResponse>>
{
    public override void Configure()
    {
        Post("/broadcasts/{Id}/attachments");
        AllowFileUploads();
        MaxRequestBodySize(StoredFile.MaxBytes * (BroadcastAttachment.MaxPerBroadcast + 1L));
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "Add files and images to a broadcast that is not yet published");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var broadcast = await db.Broadcasts.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Broadcast was not found.",
            ct
        );
        if (!string.Equals(broadcast.CreatedBy, User.Email(), StringComparison.OrdinalIgnoreCase))
        {
            throw new ForbiddenException("Only the sender can add files to a broadcast.");
        }

        if (broadcast.PublishedAt is not null)
        {
            throw new ConflictException("This broadcast was already sent, so files can no longer be added.");
        }

        IReadOnlyList<IFormFile> files = req.Files is { Count: > 0 } bound ? bound : [.. Files];
        if (files.Count == 0)
        {
            throw new BadRequestException("No file was uploaded.");
        }

        var existing = await db.BroadcastAttachments.CountAsync(x => x.BroadcastId == broadcast.Id, ct);
        if (existing + files.Count > BroadcastAttachment.MaxPerBroadcast)
        {
            throw new BadRequestException(
                $"A message can carry at most {BroadcastAttachment.MaxPerBroadcast} files."
            );
        }

        var uploadedKeys = new List<string>();
        var created = new List<BroadcastAttachment>();
        try
        {
            foreach (var upload in files)
            {
                var (fileName, contentType) = await UploadChecks.ValidateAsync(upload, ct);

                var storedName =
                    $"{BroadcastAttachment.KeyPrefix}{Guid.NewGuid():N}{FileSignatures.ExtensionFor(contentType)}";
                await using var stream = upload.OpenReadStream();
                await s3.PutObjectAsync(
                    new PutObjectRequest
                    {
                        BucketName = storage.Bucket,
                        Key = storedName,
                        InputStream = stream,
                        ContentType = contentType,
                        AutoCloseStream = false,
                        // Cloudflare R2 rejects the SDK's default chunked (streaming) signing.
                        UseChunkEncoding = false,
                    },
                    ct
                );
                uploadedKeys.Add(storedName);

                var attachment = new BroadcastAttachment
                {
                    BroadcastId = broadcast.Id,
                    FileName = fileName,
                    StoredFileName = storedName,
                    ContentType = contentType,
                    SizeBytes = upload.Length,
                    CreatedAt = DateTimeOffset.UtcNow,
                };
                created.Add(attachment);
                db.BroadcastAttachments.Add(attachment);
            }

            await db.SaveChangesAsync(ct);
        }
        catch
        {
            foreach (var key in uploadedKeys)
            {
                await s3.DeleteObjectAsync(
                    new DeleteObjectRequest { BucketName = storage.Bucket, Key = key },
                    CancellationToken.None
                );
            }

            throw;
        }

        await Send.ResponseAsync(
            [.. created.Select(x => new AttachmentResponse(x.Id, x.FileName, x.ContentType, x.SizeBytes))],
            StatusCodes.Status201Created,
            ct
        );
    }
}
