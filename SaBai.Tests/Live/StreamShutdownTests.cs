using System.Runtime.CompilerServices;
using System.Threading.Channels;
using FastEndpoints;
using SaBai.API.Endpoints.Broadcasts.List.Get;
using SaBai.API.Live;
using StreamEndpoint = SaBai.API.Endpoints.Live.Stream.Get.Endpoint;

namespace SaBai.Tests.Live;

public sealed class StreamShutdownTests
{
    [Test]
    public async Task Stopping_SendsTheShutdownNoticeLast_ThenEnds()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var stopping = new CancellationTokenSource();
        var changes = Channel.CreateUnbounded<DataChange>();
        var seen = new List<StreamItem>();

        var reading = Task.Run(
            async () =>
            {
                // As FastEndpoints enumerates it: with the stopping token.
                await foreach (
                    var item in Merge(changes, stopping.Token, timeout.Token)
                        .WithCancellation(stopping.Token)
                )
                {
                    seen.Add(item);
                }
            },
            timeout.Token
        );
        changes.Writer.TryWrite(new DataChange(["orders"]));
        await WaitForAsync(() => seen.Count == 1, timeout.Token);

        await stopping.CancelAsync();
        await reading;

        await Assert.That(seen.Count).IsEqualTo(2);
        await Assert.That(seen[0].EventName).IsEqualTo(StreamEndpoint.ChangeEvent);
        await Assert.That(seen[^1].EventName).IsEqualTo("shutdown");
        var notice = (ServerShutdownNotice)seen[^1].Data;
        await Assert.That(notice.ExpectedDowntimeSeconds).IsEqualTo(30);
    }

    [Test]
    public async Task BeforeStopping_ChangesStillFlow()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var changes = Channel.CreateUnbounded<DataChange>();
        await using var stream = Merge(changes, CancellationToken.None, timeout.Token)
            .GetAsyncEnumerator(timeout.Token);

        var next = stream.MoveNextAsync().AsTask();
        changes.Writer.TryWrite(new DataChange(["patients"]));

        await Assert.That(await next).IsTrue();
        await Assert.That(stream.Current.EventName).IsEqualTo(StreamEndpoint.ChangeEvent);
        await Assert.That(((DataChange)stream.Current.Data).Areas[0]).IsEqualTo("patients");
    }

    [Test]
    public async Task AlreadyStopping_SendsOnlyTheNotice()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var changes = Channel.CreateUnbounded<DataChange>();
        var seen = new List<StreamItem>();

        await foreach (var item in Merge(changes, new CancellationToken(true), timeout.Token))
        {
            seen.Add(item);
        }

        await Assert.That(seen.Count).IsEqualTo(1);
        await Assert.That(seen[0].EventName).IsEqualTo("shutdown");
    }

    private static IAsyncEnumerable<StreamItem> Merge(
        Channel<DataChange> changes,
        CancellationToken stopping,
        CancellationToken ct
    ) => StreamEndpoint.MergeAsync(x => Read(changes, x), NoBroadcasts, stopping, ct);

    private static async IAsyncEnumerable<DataChange> Read(
        Channel<DataChange> channel,
        [EnumeratorCancellation] CancellationToken ct
    )
    {
        await foreach (var change in channel.Reader.ReadAllAsync(ct))
        {
            yield return change;
        }
    }

    private static async IAsyncEnumerable<Response> NoBroadcasts([EnumeratorCancellation] CancellationToken ct)
    {
        await Task.Delay(Timeout.Infinite, ct);
        yield break;
    }

    private static async Task WaitForAsync(Func<bool> condition, CancellationToken ct)
    {
        while (!condition())
        {
            await Task.Delay(10, ct);
        }
    }
}
