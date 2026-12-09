using System.Runtime.CompilerServices;
using System.Threading.Channels;
using FastEndpoints;
using SaBai.API.Auth;
using SaBai.API.Live;
using SaBai.API.Push;

namespace SaBai.API.Endpoints.Live.Stream.Get;

public sealed class Endpoint(ChangeHub changes, BroadcastHub broadcasts) : EndpointWithoutRequest
{
    public const string ChangeEvent = "change";
    public const string BroadcastEvent = "broadcast";

    public override void Configure()
    {
        Get("/live/stream");
        Roles(StaffRoles.Authenticated);
        Summary(s =>
        {
            s.Summary = "Server-sent events: what changed, and clinic broadcasts, while connected";
            s.Description =
                "A `change` event (`{ \"areas\": [...] }`) each time a request saves data, naming the "
                + "areas of data it touched (for example `orders`, `medication`, `patients`) and "
                + "nothing else, so a client can reload the lists it is showing. A `broadcast` event "
                + "per broadcast published, as on `/broadcasts/stream`. One connection carries both. "
                + "Events sent while a client was disconnected are not replayed: reload on reconnect.";
        });
    }

    public override Task HandleAsync(CancellationToken ct) =>
        Send.EventStreamAsync(MergeAsync(ct), ct);

    private async IAsyncEnumerable<StreamItem> MergeAsync([EnumeratorCancellation] CancellationToken ct)
    {
        var items = Channel.CreateUnbounded<StreamItem>(new() { SingleReader = true });
        var id = 0L;
        var pumps = Task.WhenAll(
            PumpAsync(changes.SubscribeAsync(ct), ChangeEvent),
            PumpAsync(broadcasts.SubscribeAsync(ct), BroadcastEvent)
        );
        _ = pumps.ContinueWith(_ => items.Writer.TryComplete(), TaskScheduler.Default);

        await foreach (var item in items.Reader.ReadAllAsync(ct))
        {
            yield return item;
        }

        async Task PumpAsync<T>(IAsyncEnumerable<T> source, string eventName)
            where T : notnull
        {
            try
            {
                await foreach (var data in source)
                {
                    var next = Interlocked.Increment(ref id).ToString(
                        System.Globalization.CultureInfo.InvariantCulture
                    );
                    items.Writer.TryWrite(new StreamItem(next, eventName, data));
                }
            }
            catch (OperationCanceledException)
            {
                // The client went away.
            }
        }
    }
}
