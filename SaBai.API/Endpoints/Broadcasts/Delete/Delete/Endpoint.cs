using Amazon.S3;
using Amazon.S3.Model;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Broadcasts.Delete.Delete;

public sealed class Endpoint(
    AppDbContext db,
    IAmazonS3 s3,
    RustFsSettings storage,
    ILogger<Endpoint> logger
) : Endpoint<Request>
{
    public override void Configure()
    {
        Delete("/broadcasts/{Id}");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "Delete a broadcast");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var broadcast = await db.Broadcasts.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Broadcast was not found.",
            ct
        );
        // The attachment rows go with the broadcast (cascade); their bytes are removed after.
        var keys = await db
            .BroadcastAttachments.Where(x => x.BroadcastId == broadcast.Id)
            .Select(x => x.StoredFileName)
            .ToListAsync(ct);
        db.Broadcasts.Remove(broadcast);
        await db.SaveChangesAsync(ct);

        foreach (var key in keys)
        {
            try
            {
                await s3.DeleteObjectAsync(
                    new DeleteObjectRequest { BucketName = storage.Bucket, Key = key },
                    CancellationToken.None
                );
            }
            catch (Exception exception) when (exception is AmazonS3Exception or HttpRequestException)
            {
                // The message is gone and nothing links to the object any more.
                logger.LogWarning(exception, "Could not remove chat attachment {Key} from storage", key);
            }
        }

        await Send.NoContentAsync(ct);
    }
}
