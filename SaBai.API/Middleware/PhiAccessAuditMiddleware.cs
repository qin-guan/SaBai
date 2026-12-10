using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Middleware;

/// <summary>
/// Records HIPAA §164.312(b) audit entries for PHI read, search, and export requests
/// that do not mutate database rows (and therefore bypass <see cref="AuditInterceptor"/>).
/// </summary>
public sealed class PhiAccessAuditMiddleware(RequestDelegate next)
{
    /// <summary>
    /// Sent by the web app on the reads of one "download for offline use" run, with that
    /// run's id (a GUID). The run reads hundreds of records nobody is looking at, so it is
    /// recorded as one <see cref="OfflineDownloadEntityType"/> entry instead of one per request.
    /// </summary>
    public const string OfflineDownloadHeader = "X-SaBai-Offline-Download";

    /// <summary>Entity type of the single entry that stands for an offline download run.</summary>
    public const string OfflineDownloadEntityType = "OfflineDownload";

    public const string OfflineDownloadDetails =
        "Patient lists and recent patient records were copied to the device for offline use. "
        + "The individual reads of this download are not listed.";

    /// <summary>How long a run id keeps grouping reads; a download takes minutes.</summary>
    private static readonly TimeSpan OfflineDownloadWindow = TimeSpan.FromHours(1);

    /// <summary>Runs already recorded (user, run id) and when, so only the first read asks the database.</summary>
    private static readonly ConcurrentDictionary<(Guid UserId, Guid RunId), DateTimeOffset> RecordedDownloads = new();

    private static readonly (string Prefix, string EntityType)[] PhiPrefixes =
    [
        ("/patients", nameof(Patient)),
        ("/patient-records", nameof(Patient)),
        ("/patient-consult", nameof(Consult)),
        ("/visits", nameof(Visit)),
        ("/vitals", nameof(Vitals)),
        ("/child-vitals", nameof(ChildVitals)),
        ("/puberty", nameof(PubertyAssessment)),
        ("/eyesight", nameof(Eyesight)),
        ("/glasses", nameof(Eyesight)),
        ("/vision", nameof(Eyesight)),
        ("/dental", nameof(DentalConsult)),
        ("/consults", nameof(Consult)),
        ("/diagnoses", nameof(Diagnosis)),
        ("/referrals", nameof(Referral)),
        ("/orders", nameof(Order)),
        ("/pharmacy-orders", nameof(Order)),
        ("/medication-history", nameof(Order)),
        ("/files", nameof(StoredFile)),
        ("/persons", "FaceIdentity"),
        ("/fhir/r4", "FhirResource"),
    ];

    public async Task InvokeAsync(HttpContext context, AuditTrail audit, AppDbContext db, TimeProvider clock)
    {
        await next(context);

        if (context.Response.StatusCode is < 200 or >= 300)
        {
            return;
        }

        if (context.User.Identity?.IsAuthenticated != true)
        {
            return;
        }

        var path = context.Request.Path.Value;
        if (string.IsNullOrEmpty(path))
        {
            return;
        }

        var method = context.Request.Method;
        var isRead = HttpMethods.IsGet(method);
        var isFaceSearch =
            HttpMethods.IsPost(method)
            && (
                path.StartsWith("/patients/search-by-face", StringComparison.OrdinalIgnoreCase)
                || path.StartsWith("/faces/", StringComparison.OrdinalIgnoreCase)
            );

        // Avatar fetches fire on every list render and would drown the audit log.
        if (isRead && IsPatientPhoto(path))
        {
            return;
        }

        var entityType = MatchEntityType(path);
        if (entityType is null)
        {
            return;
        }

        // A resent create answered with the existing record: the response discloses it.
        if (!isRead && !isFaceSearch)
        {
            if (ClientIds.ReplayedRecord(context) is { } replayed)
            {
                await audit.RecordAsync(
                    AuditAction.Read,
                    entityType: replayed.EntityType,
                    entityId: replayed.EntityId,
                    ct: context.RequestAborted
                );
            }

            return;
        }

        var isExport =
            path.EndsWith("/pdf", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/content", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/$everything", StringComparison.OrdinalIgnoreCase);

        // Exports and face searches are always listed one by one.
        if (isRead && !isExport && OfflineDownloadRun(context) is { } run)
        {
            await RecordOfflineDownloadAsync(run.UserId, run.RunId, audit, db, clock, context.RequestAborted);
            return;
        }

        var action = isExport ? AuditAction.Exported : AuditAction.Read;
        var entityId = ExtractEntityId(path);

        await audit.RecordAsync(
            action,
            entityType: entityType,
            entityId: entityId,
            ct: context.RequestAborted
        );
    }

    /// <summary>The signed-in user and run id of a request marked as part of an offline download.</summary>
    private static (Guid UserId, Guid RunId)? OfflineDownloadRun(HttpContext context)
    {
        if (
            !Guid.TryParse(context.Request.Headers[OfflineDownloadHeader].ToString(), out var runId)
            || AuditActor.From(context).UserId is not { } userId
        )
        {
            return null;
        }

        return (userId, runId);
    }

    /// <summary>Writes the run's one entry on its first read; later reads of the run add nothing.</summary>
    private static async Task RecordOfflineDownloadAsync(
        Guid userId,
        Guid runId,
        AuditTrail audit,
        AppDbContext db,
        TimeProvider clock,
        CancellationToken ct
    )
    {
        var now = clock.GetUtcNow();
        var since = now - OfflineDownloadWindow;
        if (RecordedDownloads.TryGetValue((userId, runId), out var recordedAt) && recordedAt > since)
        {
            return;
        }

        foreach (var (key, at) in RecordedDownloads)
        {
            if (at <= since)
            {
                RecordedDownloads.TryRemove(key, out _);
            }
        }

        // Claimed before the first await, so the run's concurrent reads do not each write an entry.
        // A run id reused after the window is a new entry: it cannot hide reads indefinitely.
        if (!RecordedDownloads.TryAdd((userId, runId), now))
        {
            return;
        }

        try
        {
            // Another instance, or this one before a restart, may have recorded the run.
            var entityId = runId.ToString();
            var recorded = await db.AuditLogs.AnyAsync(
                x =>
                    x.UserId == userId
                    && x.EntityType == OfflineDownloadEntityType
                    && x.EntityId == entityId
                    && x.OccurredAt > since,
                ct
            );
            if (!recorded)
            {
                await audit.RecordAsync(
                    AuditAction.Read,
                    entityType: OfflineDownloadEntityType,
                    entityId: entityId,
                    details: OfflineDownloadDetails,
                    ct: ct
                );
            }
        }
        catch
        {
            RecordedDownloads.TryRemove((userId, runId), out _);
            throw;
        }
    }

    /// <summary>Matches <c>/patients/{guid}/photo</c>.</summary>
    private static bool IsPatientPhoto(string path)
    {
        const string prefix = "/patients/";
        const string suffix = "/photo";

        var span = path.AsSpan();
        if (
            span.Length <= prefix.Length + suffix.Length
            || !span.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            || !span.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)
        )
        {
            return false;
        }

        var id = span[prefix.Length..^suffix.Length];
        return !id.Contains('/') && Guid.TryParse(id, out _);
    }

    private static string? MatchEntityType(string path)
    {
        if (path.Equals("/fhir/r4/metadata", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        // A batch's change log names the patients it was dispensed to; the other stock reads don't.
        if (
            path.StartsWith("/medication-stock/", StringComparison.OrdinalIgnoreCase)
            && path.EndsWith("/changes", StringComparison.OrdinalIgnoreCase)
        )
        {
            return nameof(MedicationStock);
        }

        foreach (var (prefix, entityType) in PhiPrefixes)
        {
            if (path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                return entityType;
            }
        }

        return null;
    }

    private static string? ExtractEntityId(string path)
    {
        var segments = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
        foreach (var segment in segments)
        {
            if (int.TryParse(segment, out _) || Guid.TryParse(segment, out _))
            {
                return segment;
            }
        }

        return null;
    }
}
