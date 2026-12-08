using Amazon.S3;
using FastEndpoints;
using Microsoft.Extensions.Options;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Files.Content.Get;

public sealed class Endpoint(AppDbContext db, StoredObjects objects, IOptions<CachingOptions> caching)
    : Endpoint<Request>
{
    public override void Configure()
    {
        Get("/files/{Id}/content");
        Roles(StaffRoles.PatientOverview);
        Summary(s => s.Summary = "Download a clinical file from RustFS");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var file = await db.Files.FirstOrNotFoundAsync(
            x => x.Id == req.Id && !x.IsDeleted,
            "File was not found.",
            ct
        );

        try
        {
            // A file's content never changes after upload, so a cached copy is never out of date.
            // Large files are streamed from the bucket and not cached.
            await using Stream content =
                file.SizeBytes <= caching.Value.MaxCachedFileBytes
                    ? new MemoryStream(await objects.GetBytesAsync(file.StoredFileName, ct), writable: false)
                    : (await objects.GetUncachedAsync(file.StoredFileName, ct)).ResponseStream;

            // Served as an attachment with the type found on upload, never one taken from the
            // client, under a policy that keeps the content from running in the app's origin.
            var contentType = FileSignatures.ContentTypeOfStored(file.StoredFileName);
            HttpContext.Response.Headers.ContentSecurityPolicy =
                FileSignatures.DownloadContentSecurityPolicy;
            await Send.StreamAsync(
                content,
                FileSignatures.DownloadName(file.FileName, contentType, "file"),
                file.SizeBytes,
                contentType,
                cancellation: ct
            );
        }
        catch (AmazonS3Exception exception)
            when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            throw new NotFoundException("File content was not found.");
        }
    }
}
