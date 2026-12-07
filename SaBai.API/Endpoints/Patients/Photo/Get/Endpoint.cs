using Amazon.S3;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Patients.Photo.Get;

public sealed class Endpoint(AppDbContext db, StoredObjectCache objects) : Endpoint<Request>
{
    public override void Configure()
    {
        Get("/patients/{Id}/photo");
        Roles(StaffRoles.PatientOverview);
        Summary(s => s.Summary = "Download a patient's profile photo");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        // Only the photo's key is needed, not the whole patient row.
        var patient = await db
            .Patients.AsNoTracking()
            .Where(x => x.Id == req.Id)
            .Select(x => new { x.Id, x.PhotoStoredFileName })
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Patient was not found.");

        if (string.IsNullOrWhiteSpace(patient.PhotoStoredFileName))
        {
            throw new NotFoundException("Patient has no photo.");
        }

        try
        {
            // Every new photo gets a new key, so the copy kept in memory is never out of date.
            var photo = await objects.GetAsync(patient.PhotoStoredFileName, ct);
            await using var content = photo.Content;

            // The key's extension was derived from the photo's bytes on upload.
            var contentType = FileSignatures.ContentTypeOfStored(patient.PhotoStoredFileName);
            HttpContext.Response.Headers.ContentSecurityPolicy =
                FileSignatures.DownloadContentSecurityPolicy;

            await Send.StreamAsync(
                content,
                $"patient-{patient.Id}{Path.GetExtension(patient.PhotoStoredFileName)}",
                photo.Length,
                contentType,
                cancellation: ct
            );
        }
        catch (AmazonS3Exception exception)
            when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            throw new NotFoundException("Patient photo was not found.");
        }
    }
}
