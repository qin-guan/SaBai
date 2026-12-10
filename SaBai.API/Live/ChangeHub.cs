using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using SaBai.API.Telemetry;

namespace SaBai.API.Live;

/// <summary>Areas of data (see <see cref="DataAreas"/>) that a request just changed.</summary>
public sealed record DataChange(IReadOnlyList<string> Areas);

/// <summary>
/// Tells every open <c>GET /live/stream</c> connection which areas of data just changed, so
/// screens showing them reload without the user asking.
/// </summary>
/// <remarks>
/// In memory, so it reaches clients connected to this API instance only, and a client that was
/// disconnected misses what happened meanwhile. Clients therefore also reload what is on screen
/// when the stream reopens and when the app returns to the foreground.
/// </remarks>
public sealed class ChangeHub
{
    private readonly ConcurrentDictionary<Guid, Channel<DataChange>> _subscribers = new();

    public void Publish(IReadOnlyCollection<string> areas)
    {
        if (areas.Count == 0)
        {
            return;
        }

        var change = new DataChange([.. areas.Order(StringComparer.Ordinal)]);
        foreach (var channel in _subscribers.Values)
        {
            channel.Writer.TryWrite(change);
        }
    }

    /// <summary>Yields changes published after the call, until <paramref name="ct"/> is cancelled.</summary>
    public async IAsyncEnumerable<DataChange> SubscribeAsync(
        [EnumeratorCancellation] CancellationToken ct
    )
    {
        var id = Guid.NewGuid();
        // A slow client drops its oldest unread notice instead of growing without bound.
        var channel = Channel.CreateBounded<DataChange>(
            new BoundedChannelOptions(64)
            {
                FullMode = BoundedChannelFullMode.DropOldest,
                SingleReader = true,
            }
        );
        _subscribers[id] = channel;
        SaBaiMetrics.LiveSubscriberConnected();
        try
        {
            await foreach (var change in channel.Reader.ReadAllAsync(ct))
            {
                yield return change;
            }
        }
        finally
        {
            _subscribers.TryRemove(id, out _);
            SaBaiMetrics.LiveSubscriberDisconnected();
        }
    }
}
