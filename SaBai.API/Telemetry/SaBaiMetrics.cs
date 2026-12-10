using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace SaBai.API.Telemetry;

/// <summary>
/// Custom OpenTelemetry metrics for SaBai's clinic workflows. Attribute values stay low-cardinality
/// and never include PHI (no names, IDs, or free text).
/// </summary>
/// <remarks>
/// Instruments use the <c>sabai.*</c> namespace so they stand out in New Relic and other OTLP
/// backends next to ASP.NET Core / runtime metrics. The meter name must stay registered via
/// <c>AddMeter(SaBaiMetrics.MeterName)</c> in service defaults.
/// </remarks>
public static class SaBaiMetrics
{
    public const string MeterName = "SaBai";

    private static readonly Meter Meter = new(MeterName);

    private static readonly Counter<long> FaceEnrollments = Meter.CreateCounter<long>(
        "sabai.face.enrollments",
        unit: "{face}",
        description: "Face embeddings written to the identity store."
    );

    private static readonly Counter<long> FaceDeletions = Meter.CreateCounter<long>(
        "sabai.face.deletions",
        unit: "{face}",
        description: "Face embeddings removed from the identity store."
    );

    private static readonly Histogram<double> FaceSearchDuration = Meter.CreateHistogram<double>(
        "sabai.face.search.duration",
        unit: "s",
        description: "Time spent searching the face identity store."
    );

    private static readonly Histogram<double> FaceAnalyzeDuration = Meter.CreateHistogram<double>(
        "sabai.face.analyze.duration",
        unit: "s",
        description: "Time spent detecting faces and computing embeddings."
    );

    private static readonly Histogram<double> FaceDetectDuration = Meter.CreateHistogram<double>(
        "sabai.face.detect.duration",
        unit: "s",
        description: "Time spent detecting faces without embedding."
    );

    private static readonly Histogram<long> FaceSearchMatches = Meter.CreateHistogram<long>(
        "sabai.face.search.matches",
        unit: "{match}",
        description: "Number of identity matches returned by a face search."
    );

    private static readonly Histogram<long> FacesPerImage = Meter.CreateHistogram<long>(
        "sabai.face.faces_per_image",
        unit: "{face}",
        description: "Faces found in a single image analysis or detection call."
    );

    private static readonly Counter<long> OrderOperations = Meter.CreateCounter<long>(
        "sabai.order.operations",
        unit: "{operation}",
        description: "Medication order lifecycle steps (place, dispense, cancel, …)."
    );

    private static readonly Counter<long> AuthSignIns = Meter.CreateCounter<long>(
        "sabai.auth.sign_ins",
        unit: "{attempt}",
        description: "Staff sign-in attempts by outcome."
    );

    private static readonly Counter<long> SyncEntities = Meter.CreateCounter<long>(
        "sabai.sync.entities",
        unit: "{entity}",
        description: "Legacy upstream sync entities sent or left for retry."
    );

    private static readonly Histogram<double> SyncBatchDuration = Meter.CreateHistogram<double>(
        "sabai.sync.batch.duration",
        unit: "s",
        description: "Time spent draining one upstream sync batch."
    );

    private static readonly Counter<long> PushDeliveries = Meter.CreateCounter<long>(
        "sabai.push.deliveries",
        unit: "{delivery}",
        description: "Web Push delivery attempts by outcome."
    );

    private static readonly Counter<long> PatientRegistrations = Meter.CreateCounter<long>(
        "sabai.patient.registrations",
        unit: "{patient}",
        description: "New patient registrations (excluding idempotent replays)."
    );

    private static readonly Counter<long> VisitCreations = Meter.CreateCounter<long>(
        "sabai.visit.creations",
        unit: "{visit}",
        description: "New clinic visits (excluding idempotent replays)."
    );

    private static readonly Counter<long> ConsultCreations = Meter.CreateCounter<long>(
        "sabai.consult.creations",
        unit: "{consult}",
        description: "New medical consults (excluding idempotent replays)."
    );

    private static readonly Counter<long> ReferralCreations = Meter.CreateCounter<long>(
        "sabai.referral.creations",
        unit: "{referral}",
        description: "New referrals by kind (excluding idempotent replays)."
    );

    private static readonly UpDownCounter<long> LiveSubscribers = Meter.CreateUpDownCounter<long>(
        "sabai.live.subscribers",
        unit: "{connection}",
        description: "Open GET /live/stream subscribers on this API instance."
    );

    public static void FaceEnrolled() => FaceEnrollments.Add(1);

    public static void FaceDeleted(long count = 1)
    {
        if (count > 0)
        {
            FaceDeletions.Add(count);
        }
    }

    public static void FaceSearchCompleted(TimeSpan duration, int matchCount)
    {
        FaceSearchDuration.Record(duration.TotalSeconds);
        FaceSearchMatches.Record(matchCount);
    }

    public static void FaceAnalyzeCompleted(TimeSpan duration, int faceCount)
    {
        FaceAnalyzeDuration.Record(duration.TotalSeconds);
        FacesPerImage.Record(faceCount, new KeyValuePair<string, object?>("operation", "analyze"));
    }

    public static void FaceDetectCompleted(TimeSpan duration, int faceCount)
    {
        FaceDetectDuration.Record(duration.TotalSeconds);
        FacesPerImage.Record(faceCount, new KeyValuePair<string, object?>("operation", "detect"));
    }

    public static void OrderOperation(string operation) =>
        OrderOperations.Add(1, new KeyValuePair<string, object?>("operation", operation));

    public static void AuthSignIn(string result) =>
        AuthSignIns.Add(1, new KeyValuePair<string, object?>("result", result));

    public static void SyncBatchCompleted(TimeSpan duration, int sent, int failed)
    {
        SyncBatchDuration.Record(duration.TotalSeconds);
        if (sent > 0)
        {
            SyncEntities.Add(sent, new KeyValuePair<string, object?>("result", "sent"));
        }

        if (failed > 0)
        {
            SyncEntities.Add(failed, new KeyValuePair<string, object?>("result", "failed"));
        }
    }

    public static void PushDelivery(string result, long count = 1)
    {
        if (count > 0)
        {
            PushDeliveries.Add(count, new KeyValuePair<string, object?>("result", result));
        }
    }

    public static void PatientRegistered() => PatientRegistrations.Add(1);

    public static void VisitCreated() => VisitCreations.Add(1);

    public static void ConsultCreated() => ConsultCreations.Add(1);

    public static void ReferralCreated(string kind) =>
        ReferralCreations.Add(1, new KeyValuePair<string, object?>("kind", kind));

    public static void LiveSubscriberConnected() => LiveSubscribers.Add(1);

    public static void LiveSubscriberDisconnected() => LiveSubscribers.Add(-1);

    /// <summary>Times an operation and returns elapsed time when disposed.</summary>
    public static ValueStopwatch StartTimer() => ValueStopwatch.StartNew();

    public readonly struct ValueStopwatch
    {
        private readonly long _start;

        private ValueStopwatch(long start) => _start = start;

        public static ValueStopwatch StartNew() => new(Stopwatch.GetTimestamp());

        public TimeSpan Elapsed => Stopwatch.GetElapsedTime(_start);
    }
}
