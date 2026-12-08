using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Data;
using SaBai.API.Endpoints.Patients;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Faces.Reindex;

public enum FaceReindexState
{
    /// <summary>No run since the API started.</summary>
    Idle,
    Running,
    Completed,

    /// <summary>The run stopped before the end (for example the face store cannot be reached).</summary>
    Failed,
}

/// <summary>A patient whose photo could not be enrolled, and why.</summary>
public sealed record FaceReindexFailure(Guid PatientId, string Reason);

/// <summary>Progress of the current run, or the result of the last one.</summary>
public sealed record FaceReindexStatus(
    FaceReindexState State,
    DateTimeOffset? StartedAt,
    DateTimeOffset? FinishedAt,
    string? StartedBy,
    int Total,
    int Processed,
    int Enrolled,
    int AlreadyIndexed,
    int NoConsent,
    int NoFace,
    int Failed,
    string? Error,
    IReadOnlyList<FaceReindexFailure> Failures
);

/// <summary>
/// Enrols every stored patient photo in the face store, from inside the API: the importer (or
/// whoever restored the data) may have no route to Qdrant, the API always does. Each patient with
/// a photo and current biometric consent who has no face in the store gets one, embedded from the
/// photo as <c>POST /patients/{id}/faces</c> would. Patients already in the store are left alone,
/// so a run can be repeated and resumes where an interrupted one stopped.
/// One run at a time; state is kept in memory by the API instance that runs it.
/// </summary>
public sealed class FaceReindexJob(
    IServiceScopeFactory scopes,
    FaceAnalyzer analyzer,
    FaceStore store,
    IAmazonS3 s3,
    RustFsSettings storage,
    TimeProvider clock,
    SaBai.API.Caching.CacheInvalidation cacheInvalidation,
    IHostApplicationLifetime lifetime,
    ILogger<FaceReindexJob> logger
)
{
    /// <summary>How many failures the status lists; the counters cover all of them.</summary>
    public const int MaxListedFailures = 100;

    private const long MaxPixels = 50_000_000;

    private readonly Lock _gate = new();
    private readonly List<FaceReindexFailure> _failures = [];
    private FaceReindexState _state = FaceReindexState.Idle;
    private DateTimeOffset? _startedAt;
    private DateTimeOffset? _finishedAt;
    private string? _startedBy;
    private string? _error;
    private int _total, _processed, _enrolled, _alreadyIndexed, _noConsent, _noFace, _failed;

    public FaceReindexStatus Status
    {
        get
        {
            lock (_gate)
            {
                return new FaceReindexStatus(
                    _state,
                    _startedAt,
                    _finishedAt,
                    _startedBy,
                    _total,
                    _processed,
                    _enrolled,
                    _alreadyIndexed,
                    _noConsent,
                    _noFace,
                    _failed,
                    _error,
                    [.. _failures]
                );
            }
        }
    }

    /// <summary>Starts a run in the background. False when one is already running.</summary>
    public bool TryStart(string startedBy)
    {
        lock (_gate)
        {
            if (_state == FaceReindexState.Running)
            {
                return false;
            }

            _state = FaceReindexState.Running;
            _startedAt = clock.GetUtcNow();
            _finishedAt = null;
            _startedBy = startedBy;
            _error = null;
            _total = _processed = _enrolled = _alreadyIndexed = _noConsent = _noFace = _failed = 0;
            _failures.Clear();
        }

        // Outlives the request that started it; stops with the application.
        _ = Task.Run(() => RunToEndAsync(lifetime.ApplicationStopping));
        return true;
    }

    private async Task RunToEndAsync(CancellationToken ct)
    {
        string? error = null;
        try
        {
            await RunAsync(ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            error = "The server stopped before the re-index finished. Start it again to continue.";
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Face re-index stopped");
            error = $"The re-index stopped: {ex.Message}";
        }

        FaceReindexStatus status;
        lock (_gate)
        {
            _error = error;
            _state = error is null ? FaceReindexState.Completed : FaceReindexState.Failed;
            _finishedAt = clock.GetUtcNow();
        }

        status = Status;
        logger.LogInformation(
            "Face re-index {State}: {Enrolled} enrolled, {AlreadyIndexed} already indexed, {NoConsent} without consent, {NoFace} without a usable face, {Failed} failed, of {Total}",
            status.State,
            status.Enrolled,
            status.AlreadyIndexed,
            status.NoConsent,
            status.NoFace,
            status.Failed,
            status.Total
        );
    }

    private sealed record Candidate(Guid Id, string PhotoKey, string? LatestFaceId);

    private async Task RunAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var patients = await db
            .Patients.AsNoTracking()
            .Where(x => x.PhotoStoredFileName != null && x.PhotoStoredFileName != "")
            .OrderBy(x => x.Id)
            .Select(x => new Candidate(x.Id, x.PhotoStoredFileName!, x.LatestFaceId))
            .ToListAsync(ct);
        lock (_gate)
        {
            _total = patients.Count;
        }

        var consenting = await BiometricConsent.GrantedAsync(
            db,
            patients.Select(x => x.Id).ToList(),
            ct
        );
        // Loads the models and reaches Qdrant: the first place an unreachable store shows.
        var indexed = await store.LatestFacesAsync(ct);

        foreach (var patient in patients)
        {
            ct.ThrowIfCancellationRequested();
            if (!consenting.Contains(patient.Id))
            {
                Count(ref _noConsent);
                continue;
            }

            try
            {
                if (indexed.TryGetValue(PatientFaceIdentity.ForPatient(patient.Id), out var faceId))
                {
                    // In the store but not flagged on the patient (the flag drives "has a face").
                    if (patient.LatestFaceId is null)
                    {
                        await SetLatestFaceAsync(db, cacheInvalidation, patient.Id, faceId, ct);
                    }

                    Count(ref _alreadyIndexed);
                    continue;
                }

                await EnrolAsync(db, patient, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Face re-index failed for patient {PatientId}", patient.Id);
                Fail(ref _failed, patient.Id, ex.Message);
            }
        }
    }

    private async Task EnrolAsync(AppDbContext db, Candidate patient, CancellationToken ct)
    {
        RgbImage image;
        try
        {
            image = await ReadPhotoAsync(patient.PhotoKey, ct);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            Fail(ref _failed, patient.Id, "The stored photo is missing.");
            return;
        }
        catch (InvalidImageException ex)
        {
            Fail(ref _failed, patient.Id, ex.Message);
            return;
        }

        var face = FaceImages.Largest(await analyzer.AnalyzeAsync(image, ct));
        if (face is null)
        {
            Fail(ref _noFace, patient.Id, "No usable face detected in the photo.");
            return;
        }

        var stored = await store.AddAsync(
            PatientFaceIdentity.ForPatient(patient.Id),
            face.Embedding,
            ct
        );

        // As POST /patients/{id}/faces: consent withdrawn (or the patient deleted) while the
        // photo was analysed has already removed the patient's faces, so remove this one too.
        if (
            !await BiometricConsent.IsGrantedAsync(db, patient.Id, ct)
            || await SetLatestFaceAsync(db, cacheInvalidation, patient.Id, stored.FaceId, ct) == 0
        )
        {
            await store.DeleteFaceAsync(stored.FaceId, ct);
            Count(ref _noConsent);
            return;
        }

        Count(ref _enrolled);
    }

    /// <summary>
    /// A bulk update, as when consent is withdrawn: the face reference is not an edit of the
    /// patient's details, so it does not bump the row version or write an audit entry.
    /// </summary>
    private static async Task<int> SetLatestFaceAsync(
        AppDbContext db,
        SaBai.API.Caching.CacheInvalidation cacheInvalidation,
        Guid patientId,
        Guid faceId,
        CancellationToken ct
    )
    {
        var value = faceId.ToString();
        var updated = await db
            .Patients.Where(x => x.Id == patientId)
            .ExecuteUpdateAsync(x => x.SetProperty(p => p.LatestFaceId, value), ct);
        // Bypasses the change tracker, so remove the cached patient lists (patient lists show hasFace).
        await cacheInvalidation.InvalidateAsync([typeof(Domain.Patient)]);
        return updated;
    }

    private async Task<RgbImage> ReadPhotoAsync(string key, CancellationToken ct)
    {
        using var obj = await s3.GetObjectAsync(
            new GetObjectRequest { BucketName = storage.Bucket, Key = key },
            ct
        );
        if (obj.ContentLength > PatientPhoto.MaxBytes)
        {
            throw new InvalidImageException("The stored photo is too large.");
        }

        using var buffer = new MemoryStream();
        await obj.ResponseStream.CopyToAsync(buffer, ct);
        buffer.Position = 0;
        var image = RgbImage.Decode(buffer);
        if ((long)image.Width * image.Height > MaxPixels)
        {
            throw new InvalidImageException("Image resolution is too large.");
        }

        return image;
    }

    private void Count(ref int counter)
    {
        lock (_gate)
        {
            counter++;
            _processed++;
        }
    }

    private void Fail(ref int counter, Guid patientId, string reason)
    {
        lock (_gate)
        {
            counter++;
            _processed++;
            if (_failures.Count < MaxListedFailures)
            {
                _failures.Add(new FaceReindexFailure(patientId, reason));
            }
        }
    }
}
