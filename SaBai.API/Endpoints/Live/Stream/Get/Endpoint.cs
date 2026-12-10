using System.Threading.Channels;
using FastEndpoints;
using SaBai.API.Auth;
using SaBai.API.Endpoints.Broadcasts.List.Get;
using SaBai.API.Live;
using SaBai.API.Push;

namespace SaBai.API.Endpoints.Live.Stream.Get;

public sealed class Endpoint(
    ChangeHub changes,
    BroadcastHub broadcasts,
    IHostApplicationLifetime lifetime
) : EndpointWithoutRequest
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
                + "A final `shutdown` event (`{ \"expectedDowntimeSeconds\": 30 }`) when the server is about "
                + "to go offline for an update, after which the stream ends: reconnect once the "
                + "downtime has passed. "
                + "Events sent while a client was disconnected are not replayed: reload on reconnect.";
        });
    }

    public override Task HandleAsync(CancellationToken ct) =>
        Send.EventStreamAsync(
            MergeAsync(
                changes.SubscribeAsync,
                broadcasts.SubscribeAsync,
                lifetime.ApplicationStopping,
                ct
            ),
            ct
        );

    /// <summary>
    /// Merges both hubs into one stream. When <paramref name="stopping"/> fires it ends the stream
    /// with a <c>shutdown</c> event, as Kestrel does not abort open requests until the host gives up.
    /// </summary>
    /// <remarks>
    /// <paramref name="ct"/> is deliberately not the enumerator's token: FastEndpoints enumerates
    /// with <c>ApplicationStopping</c>, which would cancel the read before the notice went out.
    /// </remarks>
#pragma warning disable CS8425 // No [EnumeratorCancellation]: see the remarks.
    internal static async IAsyncEnumerable<StreamItem> MergeAsync(
        Func<CancellationToken, IAsyncEnumerable<DataChange>> openChanges,
        Func<CancellationToken, IAsyncEnumerable<Response>> openBroadcasts,
        CancellationToken stopping,
        CancellationToken ct
    )
#pragma warning restore CS8425
    {
        var items = Channel.CreateUnbounded<StreamItem>(new() { SingleReader = true });
        var id = 0L;
        // The pumps stop on this token, not on `ct`, so the reader below can still drain the notice.
        using var pumpsStop = CancellationTokenSource.CreateLinkedTokenSource(ct);
        // Registered before the pumps start: if already stopping this runs now and only the notice is sent.
        using var onStopping = stopping.Register(() =>
        {
            items.Writer.TryWrite(
                new StreamItem(NextId(), ServerShutdownNotice.EventName, ServerShutdownNotice.Default)
            );
            items.Writer.TryComplete();
            pumpsStop.Cancel();
        });
        var pumps = Task.WhenAll(
            PumpAsync(openChanges(pumpsStop.Token), ChangeEvent),
            PumpAsync(openBroadcasts(pumpsStop.Token), BroadcastEvent)
        );
        _ = pumps.ContinueWith(_ => items.Writer.TryComplete(), TaskScheduler.Default);

        await foreach (var item in items.Reader.ReadAllAsync(ct))
        {
            yield return item;
        }

        string NextId() => Interlocked.Increment(ref id).ToString(System.Globalization.CultureInfo.InvariantCulture);

        async Task PumpAsync<T>(IAsyncEnumerable<T> source, string eventName)
            where T : notnull
        {
            try
            {
                await foreach (var data in source)
                {
                    items.Writer.TryWrite(new StreamItem(NextId(), eventName, data));
                }
            }
            catch (OperationCanceledException)
            {
                // The client went away, or the app is stopping.
            }
        }
    }
}
