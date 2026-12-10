using System.Diagnostics.Metrics;
using SaBai.API.Telemetry;

namespace SaBai.Tests.Telemetry;

/// <summary>Checks that clinic-domain instruments emit under the SaBai meter.</summary>
[NotInParallel]
public sealed class SaBaiMetricsTests
{
    [Test]
    public async Task OrderOperation_EmitsCounterWithOperationAttribute()
    {
        using var listener = new MeasurementCapture("sabai.order.operations");

        SaBaiMetrics.OrderOperation("dispense");

        await Assert.That(listener.Values.Count).IsEqualTo(1);
        await Assert.That(listener.Values[0]).IsEqualTo(1);
        await Assert.That(listener.Tags[0]["operation"]).IsEqualTo("dispense");
    }

    [Test]
    public async Task AuthSignIn_EmitsResultAttribute()
    {
        using var listener = new MeasurementCapture("sabai.auth.sign_ins");

        SaBaiMetrics.AuthSignIn("succeeded");
        SaBaiMetrics.AuthSignIn("failed");

        await Assert.That(listener.Values.Count).IsEqualTo(2);
        await Assert.That(listener.Tags[0]["result"]).IsEqualTo("succeeded");
        await Assert.That(listener.Tags[1]["result"]).IsEqualTo("failed");
    }

    [Test]
    public async Task FaceSearchCompleted_RecordsDurationAndMatchCount()
    {
        using var duration = new MeasurementCapture("sabai.face.search.duration");
        using var matches = new MeasurementCapture("sabai.face.search.matches");

        SaBaiMetrics.FaceSearchCompleted(TimeSpan.FromMilliseconds(25), 3);

        await Assert.That(duration.Values.Count).IsEqualTo(1);
        await Assert.That(duration.Values[0]).IsGreaterThan(0);
        await Assert.That(matches.Values.Count).IsEqualTo(1);
        await Assert.That(matches.Values[0]).IsEqualTo(3);
    }

    [Test]
    public async Task LiveSubscribers_TracksConnectAndDisconnect()
    {
        using var listener = new MeasurementCapture("sabai.live.subscribers");

        SaBaiMetrics.LiveSubscriberConnected();
        SaBaiMetrics.LiveSubscriberDisconnected();

        await Assert.That(listener.Values.Count).IsEqualTo(2);
        await Assert.That(listener.Values[0]).IsEqualTo(1);
        await Assert.That(listener.Values[1]).IsEqualTo(-1);
    }

    [Test]
    public async Task ReferralCreated_RecordsKind()
    {
        using var listener = new MeasurementCapture("sabai.referral.creations");

        SaBaiMetrics.ReferralCreated("medical");

        await Assert.That(listener.Values.Count).IsEqualTo(1);
        await Assert.That(listener.Tags[0]["kind"]).IsEqualTo("medical");
    }

    [Test]
    public async Task SyncBatchCompleted_SplitsSentAndFailed()
    {
        using var entities = new MeasurementCapture("sabai.sync.entities");
        using var duration = new MeasurementCapture("sabai.sync.batch.duration");

        SaBaiMetrics.SyncBatchCompleted(TimeSpan.FromMilliseconds(10), sent: 2, failed: 1);

        await Assert.That(duration.Values.Count).IsEqualTo(1);
        await Assert.That(entities.Values.Count).IsEqualTo(2);
        await Assert
            .That(entities.Tags.Select(t => (string)t["result"]!).ToList())
            .IsEquivalentTo(["sent", "failed"]);
        await Assert.That(entities.Values).IsEquivalentTo([2L, 1L]);
    }

    private sealed class MeasurementCapture : IDisposable
    {
        private readonly MeterListener _listener = new();

        public List<long> Values { get; } = [];
        public List<Dictionary<string, object?>> Tags { get; } = [];

        public MeasurementCapture(string instrumentName)
        {
            _listener.InstrumentPublished = (instrument, listener) =>
            {
                if (
                    instrument.Meter.Name == SaBaiMetrics.MeterName
                    && instrument.Name == instrumentName
                )
                {
                    listener.EnableMeasurementEvents(instrument);
                }
            };
            _listener.SetMeasurementEventCallback<long>(
                (instrument, measurement, tags, state) =>
                {
                    Values.Add(measurement);
                    Tags.Add(tags.ToArray().ToDictionary(t => t.Key, t => t.Value));
                }
            );
            _listener.SetMeasurementEventCallback<double>(
                (instrument, measurement, tags, state) =>
                {
                    Values.Add((long)(measurement * 1000)); // ms scale for assertions that only need > 0
                    Tags.Add(tags.ToArray().ToDictionary(t => t.Key, t => t.Value));
                }
            );
            _listener.Start();
        }

        public void Dispose() => _listener.Dispose();
    }
}
