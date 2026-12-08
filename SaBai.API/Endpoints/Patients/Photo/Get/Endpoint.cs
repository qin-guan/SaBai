using Amazon.S3;
using Amazon.S3.Model;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Patients.Photo.Get;

public sealed class Endpoint(
    AppDbContext db,
    IAmazonS3 s3,
    RustFsSettings storage,
    ILogger<Endpoint> logger
) : Endpoint<Request>
{
    /// <summary>Value of the <c>size</c> query parameter that asks for the thumbnail.</summary>
    private const string ThumbnailSize = "thumb";

    public override void Configure()
    {
        Get("/patients/{Id}/photo");
        Roles(StaffRoles.PatientOverview);
        Summary(s =>
        {
            s.Summary = "Download a patient's profile photo";
            s.Description =
                "With ?size=thumb, a small JPEG for lists and banners instead of the full photo. "
                + "Answers 304 to If-None-Match when the browser's copy is current.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var patient = await db
            .Patients.AsNoTracking()
            .FirstOrNotFoundAsync(x => x.Id == req.Id, "Patient was not found.", ct);

        if (string.IsNullOrWhiteSpace(patient.PhotoStoredFileName))
        {
            throw new NotFoundException("Patient has no photo.");
        }

        var key = patient.PhotoStoredFileName;
        var thumbnail = string.Equals(
            Query<string>("size", isRequired: false),
            ThumbnailSize,
            StringComparison.OrdinalIgnoreCase
        );

        // The browser already has this photo: no read from storage, no body.
        if (StoredObjectCaching.IsNotModified(HttpContext, key, thumbnail ? ThumbnailSize : ""))
        {
            await Send.ResultAsync(Results.StatusCode(StatusCodes.Status304NotModified));
            return;
        }

        HttpContext.Response.Headers.ContentSecurityPolicy =
            FileSignatures.DownloadContentSecurityPolicy;

        try
        {
            if (thumbnail)
            {
                await SendThumbnailAsync(patient.Id, key, ct);
                return;
            }

            using var obj = await s3.GetObjectAsync(
                new GetObjectRequest { BucketName = storage.Bucket, Key = key },
                ct
            );

            // The key's extension was derived from the photo's bytes on upload.
            await Send.StreamAsync(
                obj.ResponseStream,
                $"patient-{patient.Id}{Path.GetExtension(key)}",
                obj.ContentLength,
                FileSignatures.ContentTypeOfStored(key),
                cancellation: ct
            );
        }
        catch (AmazonS3Exception exception)
            when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            throw new NotFoundException("Patient photo was not found.");
        }
    }

    /// <summary>
    /// Sends the stored thumbnail. A photo stored before thumbnails existed (or whose thumbnail
    /// failed to store) has none: it is made from the photo now and stored for the next time.
    /// </summary>
    private async Task SendThumbnailAsync(Guid patientId, string key, CancellationToken ct)
    {
        var fileName = $"patient-{patientId}-thumb.jpg";
        try
        {
            using var stored = await s3.GetObjectAsync(
                new GetObjectRequest
                {
                    BucketName = storage.Bucket,
                    Key = PatientPhoto.ThumbnailKey(key),
                },
                ct
            );
            await Send.StreamAsync(
                stored.ResponseStream,
                fileName,
                stored.ContentLength,
                FileSignatures.Jpeg,
                cancellation: ct
            );
            return;
        }
        catch (AmazonS3Exception exception)
            when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            // Made below.
        }

        using var photo = await s3.GetObjectAsync(
            new GetObjectRequest { BucketName = storage.Bucket, Key = key },
            ct
        );
        if (photo.ContentLength > PatientPhoto.MaxBytes)
        {
            throw new NotFoundException("Patient photo is too large to make a thumbnail of.");
        }

        using var buffer = new MemoryStream();
        await photo.ResponseStream.CopyToAsync(buffer, ct);
        buffer.Position = 0;

        byte[] thumbnail;
        try
        {
            thumbnail = PatientPhoto.Thumbnail(RgbImage.Decode(buffer));
        }
        catch (InvalidImageException)
        {
            throw new NotFoundException("Patient photo could not be read.");
        }

        await PatientPhoto.StoreThumbnailAsync(s3, storage, key, thumbnail, logger, ct);
        await Send.BytesAsync(thumbnail, fileName, FileSignatures.Jpeg, cancellation: ct);
    }
}
