using System.Collections.Concurrent;
using Microsoft.Extensions.Options;

namespace SaBai.API.Caching;

/// <summary>
/// Keeps the latest result of large reads that are the same for every staff user (the patient
/// lists, the reference lists) in memory, so that many devices loading the same page cost one
/// database query instead of one each.
/// </summary>
/// <remarks>
/// An entry is used only while none of the entity types it was read from has been written
/// since (<see cref="ChangeVersions"/>) and it is younger than
/// <see cref="CachingOptions.SharedReadTtl"/>. Requests that miss at the same time share one
/// read. Only the newest result per key is kept, so memory stays bounded by the number of keys.
/// </remarks>
public sealed class SharedReadCache(
    ChangeVersions versions,
    IOptions<CachingOptions> options,
    TimeProvider clock
)
{
    private sealed record Entry(string Stamp, object Value, DateTimeOffset ReadAt);

    private readonly ConcurrentDictionary<string, Entry> _entries = new();
    private readonly ConcurrentDictionary<(string Key, string Stamp), Lazy<Task<object>>> _reading =
        new();

    /// <summary>
    /// The cached result for <paramref name="key"/>, or the result of <paramref name="read"/>
    /// when there is none still valid. <paramref name="dependsOn"/> lists every entity type the
    /// read looks at; a write to any of them invalidates the entry.
    /// </summary>
    /// <remarks>
    /// <paramref name="read"/> may be shared by several requests, so it must not use a scoped
    /// service of the request that happens to start it: it is given its own scope.
    /// </remarks>
    public async Task<T> GetOrReadAsync<T>(
        string key,
        IReadOnlyList<Type> dependsOn,
        IServiceScopeFactory scopes,
        Func<IServiceProvider, CancellationToken, Task<T>> read,
        CancellationToken ct
    )
        where T : class
    {
        var ttl = options.Value.SharedReadTtl;
        if (ttl <= TimeSpan.Zero)
        {
            await using var scope = scopes.CreateAsyncScope();
            return await read(scope.ServiceProvider, ct);
        }

        // Taken before reading: a write that lands during the read changes the stamp, so the
        // result is not kept under the new state.
        var stamp = versions.Stamp(dependsOn);
        if (
            _entries.TryGetValue(key, out var entry)
            && entry.Stamp == stamp
            && clock.GetUtcNow() - entry.ReadAt < ttl
        )
        {
            return (T)entry.Value;
        }

        var reading = _reading.GetOrAdd(
            (key, stamp),
            _ => new Lazy<Task<object>>(() => ReadAndStoreAsync(key, stamp, dependsOn, scopes, read))
        );
        // Each request waits under its own cancellation; the shared read carries on for the others.
        return (T)await reading.Value.WaitAsync(ct);
    }

    private async Task<object> ReadAndStoreAsync<T>(
        string key,
        string stamp,
        IReadOnlyList<Type> dependsOn,
        IServiceScopeFactory scopes,
        Func<IServiceProvider, CancellationToken, Task<T>> read
    )
        where T : class
    {
        try
        {
            var readAt = clock.GetUtcNow();
            T value;
            await using (var scope = scopes.CreateAsyncScope())
            {
                using var timeout = new CancellationTokenSource(options.Value.SharedReadTimeout);
                value = await read(scope.ServiceProvider, timeout.Token);
            }

            // Kept only if nothing it depends on was written meanwhile.
            if (versions.Stamp(dependsOn) == stamp)
            {
                _entries[key] = new Entry(stamp, value, readAt);
            }

            return value;
        }
        finally
        {
            _reading.TryRemove((key, stamp), out _);
        }
    }

    /// <summary>Drops every cached result (tests, or after writes made outside this process).</summary>
    public void Clear() => _entries.Clear();
}
