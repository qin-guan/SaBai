using SaBai.API.Sync;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Endpoints.Faces;
using SaBai.API.Endpoints.Patients;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;
using SaBai.Import.Upstream;
using Ids = SaBai.API.Sync.DeterministicIds;

namespace SaBai.Import.Importing;

/// <summary>Turns a photo into the face embedding to enrol (the most prominent face), or null.</summary>
public interface IFaceEmbedder
{
    Task<float[]?> EmbedLargestFaceAsync(RgbImage image, CancellationToken ct);
}

/// <summary>The API's own pipeline: <see cref="FaceAnalyzer"/> and <see cref="FaceImages.Largest"/>.</summary>
public sealed class AnalyzerFaceEmbedder(FaceAnalyzer analyzer) : IFaceEmbedder
{
    public async Task<float[]?> EmbedLargestFaceAsync(RgbImage image, CancellationToken ct) =>
        FaceImages.Largest(await analyzer.AnalyzeAsync(image, ct))?.Embedding;
}

/// <summary>Which patients without a consent record in SaBai the import records a biometric consent for.</summary>
public enum AssumedFaceConsent
{
    /// <summary>Nobody: only patients whose consent is already recorded in SaBai are enrolled.</summary>
    None,

    /// <summary>Patients upstream had enrolled in face search (they have a Rekognition face id).</summary>
    UpstreamEnrolled,

    /// <summary>Every imported patient with a photo.</summary>
    All,
}

public sealed record MediaOptions(
    bool DryRun,
    int Concurrency,
    AssumedFaceConsent AssumeFaceConsent,
    bool IncludeFiles,
    string? CloudinaryUrlPrefix,
    /// <summary>Store photos but leave face enrolment to the SaBai server (no access to Qdrant from here).</summary>
    bool SkipFaces = false
);

/// <summary>
/// Phase 2: for patients the data phase imported, stores the upstream photo (downloaded from
/// Cloudinary) the way <c>PUT /patients/{id}/photo</c> does, enrols the face the way
/// <c>POST /patients/{id}/faces</c> does (biometric consent required), and copies the patient's
/// files from upstream's S3 (through the <see cref="IUpstreamSource"/>) the way
/// <c>POST /files</c> stores them. Each step is skipped when it
/// is already done, so the phase can be re-run to resume; a failure is reported and the rest
/// continue.
/// </summary>
public sealed class MediaImporter(
    IServiceProvider services,
    IUpstreamSource upstream,
    MediaDownloader downloader,
    IFaceEmbedder embedder,
    ImportReport report,
    MediaOptions options,
    Action<string> log
)
{
    public const string Photos = "patient photos";
    public const string Faces = "patient faces";
    public const string Files = "patient files";
    public const string DentalPhotos = "dental mouth photos";
    public const string DentalAttachments = "dental attachments";

    private const long MaxPixels = 50_000_000;

    private int _noConsent;
    private int _notImported;
    private int _leftForServer;
    private Guid _importUser;

    public async Task RunAsync(CancellationToken ct)
    {
        await using (var scope = services.CreateAsyncScope())
        {
            _importUser = await ImportActor.EnsureUserAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), options.DryRun, ct);
        }

        using var actor = ImportActor.Begin("media", _importUser);
        log("Reading upstream patients (read-only)...");
        var patients = await upstream.ListPatientsAsync(ct);
        log($"  {patients.Count} patients; downloading photos{(options.IncludeFiles ? " and files" : "")}...");

        var done = 0;
        await Parallel.ForEachAsync(
            patients,
            new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, options.Concurrency), CancellationToken = ct },
            async (patient, token) =>
            {
                await ProcessAsync(patient, token);
                if (Interlocked.Increment(ref done) % 50 == 0)
                {
                    log($"  {done}/{patients.Count} patients");
                }
            }
        );

        if (options.IncludeFiles)
        {
            await DentalFilesAsync(ct);
        }

        if (_notImported > 0)
        {
            report.Note($"{_notImported} patient(s) are not in SaBai yet, so their media was not checked (dry run)");
        }

        if (_leftForServer > 0)
        {
            report.Note(
                $"{_leftForServer} face(s) left for the SaBai server to enrol (--skip-faces): an admin starts it in "
                    + "Settings > Face Index > Re-index faces (POST /faces/reindex)"
            );
        }

        if (_noConsent > 0)
        {
            report.Note(
                $"{_noConsent} face(s) not enrolled: the patient has no biometric consent here "
                    + "(record it in SaBai, or re-run media with --assume-face-consent enrolled|all; see README)"
            );
        }
    }

    private async Task ProcessAsync(UpPatient up, CancellationToken ct)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var url = PhotoUrl(up);
        if (url is null && !options.IncludeFiles && !options.DryRun)
        {
            return; // no photo and no files to copy: nothing to look up
        }

        var patient = await db.Patients.FirstOrDefaultAsync(x => x.Id == Ids.Patient(up.Id), ct);
        if (url is not null)
        {
            report.Fetched(Photos, 1);
            report.Fetched(Faces, 1);
        }

        if (patient is null)
        {
            if (options.DryRun)
            {
                // Expected in a dry run of "all": the data phase wrote nothing.
                Interlocked.Increment(ref _notImported);
                if (url is not null)
                {
                    report.Record(Photos, Outcome.Skipped);
                    report.Record(Faces, Outcome.Skipped);
                }
            }
            else if (url is not null)
            {
                report.Fail(Photos, $"patient {up.Id}", "patient is not in SaBai (run the data phase first)");
                report.Record(Faces, Outcome.Skipped);
            }

            return;
        }

        if (url is not null)
        {
            var photo = await PhotoAsync(db, scope.ServiceProvider, up, patient, url, ct);
            await FaceAsync(db, scope.ServiceProvider, up, patient, url, photo, ct);
        }

        if (options.IncludeFiles)
        {
            await FilesAsync(db, scope.ServiceProvider, up, patient, ct);
        }
    }

    private Uri? PhotoUrl(UpPatient up)
    {
        if (!string.IsNullOrWhiteSpace(options.CloudinaryUrlPrefix) && !string.IsNullOrWhiteSpace(up.PatientImagePublicId))
        {
            return new Uri($"{options.CloudinaryUrlPrefix.TrimEnd('/')}/{up.PatientImagePublicId.TrimStart('/')}");
        }

        return Uri.TryCreate(up.PatientImageUrl, UriKind.Absolute, out var uri) ? uri : null;
    }

    /// <summary>The validated photo bytes when they were downloaded in this run.</summary>
    private async Task<(byte[] Bytes, RgbImage Image)?> PhotoAsync(
        AppDbContext db,
        IServiceProvider sp,
        UpPatient up,
        Patient patient,
        Uri url,
        CancellationToken ct
    )
    {
        if (patient.PhotoStoredFileName is not null)
        {
            report.Record(Photos, Outcome.Skipped);
            return null;
        }

        try
        {
            var (bytes, contentType, image) = await DownloadImageAsync(url, ct);
            if (!options.DryRun)
            {
                var key = $"patients/{patient.Id}/{Ids.PatientPhoto(up.Id):N}{FileSignatures.ExtensionFor(contentType)}";
                await PutAsync(sp, key, bytes, contentType, ct);
                patient.PhotoStoredFileName = key;
                await db.SaveChangesAsync(ct);
            }

            report.Record(Photos, Outcome.Created);
            return (bytes, image);
        }
        catch (Exception ex) when (IsItemError(ex, ct))
        {
            report.Fail(Photos, $"patient {up.Id}", ex.Message);
            return null;
        }
    }

    private async Task FaceAsync(
        AppDbContext db,
        IServiceProvider sp,
        UpPatient up,
        Patient patient,
        Uri url,
        (byte[] Bytes, RgbImage Image)? photo,
        CancellationToken ct
    )
    {
        if (patient.LatestFaceId is not null)
        {
            report.Record(Faces, Outcome.Skipped);
            return;
        }

        try
        {
            var consent = await ConsentAsync(db, up, patient, ct);
            if (consent == Consent.None)
            {
                Interlocked.Increment(ref _noConsent);
                report.Record(Faces, Outcome.Skipped);
                return;
            }

            if (options.SkipFaces)
            {
                // Qdrant is not reachable from here: the server enrols the stored photo later
                // (POST /faces/reindex), for patients whose consent is on record by then.
                if (patient.PhotoStoredFileName is not null || options.DryRun)
                {
                    if (consent == Consent.ToRecord && !options.DryRun)
                    {
                        await RecordConsentAsync(db, up, patient, ct);
                    }

                    Interlocked.Increment(ref _leftForServer);
                }

                report.Record(Faces, Outcome.Skipped);
                return;
            }

            if (options.DryRun)
            {
                report.Record(Faces, Outcome.Created);
                return;
            }

            var store = sp.GetRequiredService<FaceStore>();
            var personId = PatientFaceIdentity.ForPatient(patient.Id);
            // A face stored by an earlier run that stopped before saving the patient: use it.
            var existing = consent == Consent.Granted ? await store.ListAsync(personId, ct) : [];
            if (existing.Count > 0)
            {
                patient.LatestFaceId = existing[^1].FaceId.ToString();
                await db.SaveChangesAsync(ct);
                report.Record(Faces, Outcome.Updated);
                return;
            }

            var image = photo?.Image ?? (await DownloadImageAsync(url, ct)).Image;
            var embedding = await embedder.EmbedLargestFaceAsync(image, ct)
                ?? throw new MediaException("No usable face detected in the upstream photo.");
            if (consent == Consent.ToRecord)
            {
                await RecordConsentAsync(db, up, patient, ct);
            }

            var stored = await store.AddAsync(personId, embedding, ct);
            // As the API does: consent withdrawn meanwhile removes the face just stored.
            if (!await BiometricConsent.IsGrantedAsync(db, patient.Id, ct))
            {
                await store.DeleteFaceAsync(stored.FaceId, ct);
                throw new MediaException("biometric consent was withdrawn during the import");
            }

            patient.LatestFaceId = stored.FaceId.ToString();
            await db.SaveChangesAsync(ct);
            report.Record(Faces, Outcome.Created);
        }
        catch (Exception ex) when (IsItemError(ex, ct))
        {
            report.Fail(Faces, $"patient {up.Id}", ex.Message);
        }
    }

    private enum Consent
    {
        None,
        Granted,
        ToRecord,
    }

    /// <summary>
    /// Faces are only enrolled with current biometric consent, as through the API. Upstream has
    /// no consent records. With <c>--assume-face-consent enrolled</c>, a consent is recorded for
    /// patients upstream had enrolled in face search (it has a Rekognition face id), attributed
    /// to the import account and labelled as such, once a usable face was found. A consent
    /// recorded by an earlier run and revoked since is respected.
    /// With <c>--assume-face-consent all</c> that is done for every patient with a photo. Either way
    /// a patient with any biometric consent record here (a refusal, a withdrawal) is left alone.
    /// </summary>
    private async Task<Consent> ConsentAsync(AppDbContext db, UpPatient up, Patient patient, CancellationToken ct)
    {
        if (await BiometricConsent.IsGrantedAsync(db, patient.Id, ct))
        {
            return Consent.Granted;
        }

        var assumed = options.AssumeFaceConsent switch
        {
            AssumedFaceConsent.All => true,
            AssumedFaceConsent.UpstreamEnrolled => !string.IsNullOrWhiteSpace(up.RekognitionFaceId),
            _ => false,
        };
        if (
            !assumed
            // What was decided in SaBai stands: never record over a refusal or a withdrawal.
            || await db.PatientConsents.AnyAsync(
                x => x.PatientId == patient.Id && x.ConsentType == ConsentType.BiometricFaceRecognition,
                ct
            )
        )
        {
            return Consent.None;
        }

        return Consent.ToRecord;
    }

    private async Task RecordConsentAsync(AppDbContext db, UpPatient up, Patient patient, CancellationToken ct)
    {
        db.PatientConsents.Add(
            new PatientConsent
            {
                Id = Ids.FaceConsent(up.Id),
                PatientId = patient.Id,
                ConsentType = ConsentType.BiometricFaceRecognition,
                Granted = true,
                RecordedAt = DateTimeOffset.UtcNow,
                RecordedByUserId = _importUser,
                Notes = string.IsNullOrWhiteSpace(up.RekognitionFaceId)
                    ? "Recorded by the upstream import (--assume-face-consent all): consent was assumed for every "
                        + "imported patient. Not a consent given in SaBai."
                    : "Recorded by the upstream import: the patient's face was enrolled in face search in "
                        + "project-sabai. Not a consent given in SaBai.",
            }
        );
        await db.SaveChangesAsync(ct);
    }

    private async Task FilesAsync(AppDbContext db, IServiceProvider sp, UpPatient up, Patient patient, CancellationToken ct)
    {
        IReadOnlyList<UpFile> files;
        try
        {
            files = await upstream.ListFilesAsync(up.Id, ct);
        }
        catch (Exception ex) when (ex is UpstreamException or UpstreamDatabaseException)
        {
            report.Fail(Files, $"list for patient {up.Id}", ex.Message);
            return;
        }

        report.Fetched(Files, files.Count);
        foreach (var file in files)
        {
            var id = Ids.File(file.Id);
            try
            {
                var present = await db.Files.FirstOrDefaultAsync(x => x.Id == id, ct);
                if (present is not null)
                {
                    // A file deleted upstream since an earlier run is deleted here too; one restored
                    // or deleted here is never changed back.
                    if (file.IsDeleted && !present.IsDeleted && !options.DryRun)
                    {
                        present.IsDeleted = true;
                        await db.SaveChangesAsync(ct);
                        report.Record(Files, Outcome.Updated);
                    }
                    else
                    {
                        report.Record(Files, Outcome.Skipped);
                    }

                    continue;
                }

                var name = Path.GetFileName(file.FileName.Trim());
                if (string.IsNullOrWhiteSpace(name) || name.Length > 255)
                {
                    throw new MediaException("file name is empty or longer than 255 characters");
                }

                var bytes = await upstream.ReadFileAsync(file, StoredFile.MaxBytes, ct);
                if (bytes.Length == 0)
                {
                    throw new MediaException("file is empty");
                }

                // The type comes from the bytes, as in POST /files.
                var contentType = await FileSignatures.DetectAsync(new MemoryStream(bytes), ct);
                if (contentType is null || !StoredFile.AllowedContentTypes.Contains(contentType))
                {
                    throw new MediaException("only PDF, JPEG, PNG and DOCX files can be stored");
                }

                if (!options.DryRun)
                {
                    var storedName = $"{id:N}{FileSignatures.ExtensionFor(contentType)}";
                    await PutAsync(sp, storedName, bytes, contentType, ct);
                    db.Files.Add(
                        new StoredFile
                        {
                            Id = id,
                            PatientId = patient.Id,
                            FileName = name,
                            StoredFileName = storedName,
                            Description = file.Description ?? "",
                            SizeBytes = bytes.Length,
                            // Soft-deleted upstream (database source only): kept, flagged deleted.
                            IsDeleted = file.IsDeleted,
                            CreatedAt = file.CreatedAt,
                        }
                    );
                    await db.SaveChangesAsync(ct);
                }

                report.Record(Files, Outcome.Created);
            }
            catch (Exception ex) when (IsItemError(ex, ct))
            {
                db.ChangeTracker.Clear();
                report.Fail(Files, $"{file.Id} (patient {up.Id})", ex.Message);
            }
        }
    }


    /// <summary>
    /// Links dental consultations to their files, which only exist here once the files were copied:
    /// the mouth photo (<c>dental.mouth_photo_file_id</c>) becomes <c>ImageFileId</c>, the visit's
    /// <c>dental_attachments</c> become <see cref="DentalAttachment"/> rows. Links to files that were
    /// not copied (failed, skipped, deleted upstream for the photo) are left out and counted. An
    /// <c>ImageFileId</c> already set here (a choice made in SaBai) is never replaced.
    /// </summary>
    private async Task DentalFilesAsync(CancellationToken ct)
    {
        UpDentalFileLinks links;
        try
        {
            links = await upstream.ListDentalFileLinksAsync(ct);
        }
        catch (Exception ex) when (ex is UpstreamException or UpstreamDatabaseException)
        {
            report.Fail(DentalPhotos, "list", ex.Message);
            return;
        }

        report.Fetched(DentalPhotos, links.MouthPhotos.Count);
        report.Fetched(DentalAttachments, links.Attachments.Count);
        if (links.MouthPhotos.Count == 0 && links.Attachments.Count == 0)
        {
            return;
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var fileIds = links.MouthPhotos.Select(x => Ids.File(x.FileId)).Concat(links.Attachments.Select(x => Ids.File(x.FileId))).Distinct().ToArray();
        var files = await db.Files.AsNoTracking().Where(x => fileIds.Contains(x.Id))
            .Select(x => new { x.Id, x.IsDeleted, x.CreatedAt })
            .ToDictionaryAsync(x => x.Id, ct);
        var dentalIds = links.MouthPhotos.Select(x => Ids.Dental(x.DentalId)).ToArray();
        var byId = await db.DentalConsults.Where(x => dentalIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var visitIds = links.Attachments.Select(x => Ids.Visit(x.VisitId)).Distinct().ToArray();
        var byVisit = await db.DentalConsults.Include(x => x.Attachments).Where(x => visitIds.Contains(x.VisitId))
            .ToDictionaryAsync(x => x.VisitId, ct);

        var noConsult = 0;
        var noFile = 0;
        var deletedPhoto = 0;
        var pending = new List<(string Entity, string Key, Outcome Outcome)>();
        foreach (var photo in links.MouthPhotos)
        {
            if (!byId.TryGetValue(Ids.Dental(photo.DentalId), out var consult))
            {
                noConsult++;
                pending.Add((DentalPhotos, "", Outcome.Skipped));
            }
            else if (!files.TryGetValue(Ids.File(photo.FileId), out var file))
            {
                noFile++;
                pending.Add((DentalPhotos, "", Outcome.Skipped));
            }
            else if (file.IsDeleted)
            {
                // Upstream shows no photo for a deleted file, and SaBai refuses to link one.
                deletedPhoto++;
                pending.Add((DentalPhotos, "", Outcome.Skipped));
            }
            else if (consult.ImageFileId is not null)
            {
                pending.Add((DentalPhotos, "", Outcome.Skipped));
            }
            else
            {
                consult.ImageFileId = file.Id;
                pending.Add((DentalPhotos, $"dental {photo.DentalId}", Outcome.Created));
            }
        }

        foreach (var attachment in links.Attachments)
        {
            if (!byVisit.TryGetValue(Ids.Visit(attachment.VisitId), out var consult))
            {
                noConsult++;
                pending.Add((DentalAttachments, "", Outcome.Skipped));
            }
            else if (!files.TryGetValue(Ids.File(attachment.FileId), out var file))
            {
                noFile++;
                pending.Add((DentalAttachments, "", Outcome.Skipped));
            }
            else if (consult.Attachments.Any(x => x.FileId == file.Id))
            {
                pending.Add((DentalAttachments, "", Outcome.Skipped));
            }
            else
            {
                var added = new DentalAttachment
                {
                    Id = Ids.DentalAttachment(attachment.VisitId, attachment.FileId),
                    DentalConsultId = consult.Id,
                    FileId = file.Id,
                    CreatedAt = file.CreatedAt,
                };
                consult.Attachments.Add(added);
                if (options.DryRun)
                {
                    db.Entry(added).State = EntityState.Detached;
                }

                pending.Add((DentalAttachments, $"visit {attachment.VisitId} file {attachment.FileId}", Outcome.Created));
            }
        }

        if (!options.DryRun)
        {
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex)
            {
                var reason = ex.InnerException?.Message ?? ex.Message;
                foreach (var (entity, key, _) in pending.Where(x => x.Outcome == Outcome.Created))
                {
                    report.Fail(entity, key, reason);
                }

                pending.RemoveAll(x => x.Outcome == Outcome.Created);
            }
        }

        foreach (var (entity, _, outcome) in pending)
        {
            report.Record(entity, outcome);
        }

        if (noConsult > 0)
        {
            report.Note($"{noConsult} dental file link(s) not set: the dental consultation is not in SaBai (not imported, or a dry run)");
        }

        if (noFile > 0)
        {
            report.Note($"{noFile} dental file link(s) not set: the file was not copied (failed, left out by --skip-files, or not returned by the source)");
        }

        if (deletedPhoto > 0)
        {
            report.Note($"{deletedPhoto} dental mouth photo(s) not linked: the file is deleted upstream (the file itself was imported, flagged deleted)");
        }
    }

    /// <summary>Downloads and checks a photo as <c>PatientPhoto.ReadValidatedAsync</c> does.</summary>
    private async Task<(byte[] Bytes, string ContentType, RgbImage Image)> DownloadImageAsync(Uri url, CancellationToken ct)
    {
        var bytes = await downloader.GetAsync(url, PatientPhoto.MaxBytes, ct);
        var contentType = await FileSignatures.DetectAsync(new MemoryStream(bytes), ct);
        if (contentType is null || !FileSignatures.IsImage(contentType))
        {
            throw new MediaException("the photo is not a JPEG or PNG image");
        }

        var image = RgbImage.Decode(new MemoryStream(bytes));
        if ((long)image.Width * image.Height > MaxPixels)
        {
            throw new MediaException("image resolution is too large");
        }

        return (bytes, contentType, image);
    }

    private static async Task PutAsync(IServiceProvider sp, string key, byte[] bytes, string contentType, CancellationToken ct)
    {
        var s3 = sp.GetRequiredService<IAmazonS3>();
        var storage = sp.GetRequiredService<RustFsSettings>();
        await using var stream = new MemoryStream(bytes);
        await s3.PutObjectAsync(
            new PutObjectRequest
            {
                BucketName = storage.Bucket,
                Key = key,
                InputStream = stream,
                ContentType = contentType,
                AutoCloseStream = false,
                // Cloudflare R2 rejects the SDK's default chunked (streaming) signing.
                UseChunkEncoding = false,
            },
            ct
        );
    }

    /// <summary>Per-item problems are reported; a read-only violation or cancellation stops the run.</summary>
    private static bool IsItemError(Exception ex, CancellationToken ct) =>
        ex is not ReadOnlyViolationException and not UpstreamCredentialException
        && !(ex is OperationCanceledException && ct.IsCancellationRequested);
}

public sealed class MediaException(string message) : Exception(message);
