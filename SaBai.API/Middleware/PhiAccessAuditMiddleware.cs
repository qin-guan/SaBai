using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Middleware;

/// <summary>
/// Records audit entries for PHI exports, face searches, and replayed creates
/// that do not mutate database rows (and therefore bypass <see cref="AuditInterceptor"/>).
/// </summary>
public sealed class PhiAccessAuditMiddleware(RequestDelegate next)
{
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

    public async Task InvokeAsync(HttpContext context, AuditTrail audit)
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

        // Plain views and list reads are not logged: they dominate the table and say little.
        // Only exports and face searches (which identify a person from a photo) are kept.
        if (isRead && !isExport)
        {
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
