using Microsoft.Extensions.Options;
using SaBai.API.Caching;

namespace SaBai.Tests.Caching;

/// <summary><see cref="SharedReadCache"/> on its own, without the API.</summary>
public sealed class SharedReadCacheUnitTests
{
    private sealed record Value(int Read);

    private sealed class Patient;

    private sealed class Village;

    private static readonly IServiceScopeFactory Scopes = new ServiceCollection()
        .BuildServiceProvider()
        .GetRequiredService<IServiceScopeFactory>();

    private static SharedReadCache Create(ChangeVersions versions, TimeSpan? ttl = null) =>
        new(
            versions,
            Options.Create(new CachingOptions { SharedReadTtl = ttl ?? TimeSpan.FromMinutes(5) }),
            TimeProvider.System
        );

    [Test]
    public async Task RepeatedReads_HitTheCache_UntilADependencyIsWritten()
    {
        var versions = new ChangeVersions();
        var cache = Create(versions);
        var reads = 0;
        Task<Value> Read(IServiceProvider _, CancellationToken __) => Task.FromResult(new Value(++reads));

        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await Assert.That(reads).IsEqualTo(1);

        // A write to an unrelated type keeps the entry.
        versions.Bump(typeof(Village));
        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await Assert.That(reads).IsEqualTo(1);

        versions.Bump(typeof(Patient));
        var after = await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await Assert.That(reads).IsEqualTo(2);
        await Assert.That(after.Read).IsEqualTo(2);
    }

    [Test]
    public async Task ConcurrentMisses_ShareOneRead()
    {
        var cache = Create(new ChangeVersions());
        var reads = 0;
        var release = new TaskCompletionSource();
        async Task<Value> Read(IServiceProvider _, CancellationToken __)
        {
            Interlocked.Increment(ref reads);
            await release.Task;
            return new Value(reads);
        }

        var waiting = Enumerable
            .Range(0, 20)
            .Select(_ => cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default))
            .ToList();
        release.SetResult();
        await Task.WhenAll(waiting);

        await Assert.That(reads).IsEqualTo(1);
    }

    [Test]
    public async Task AWriteDuringTheRead_KeepsTheResultOutOfTheCache()
    {
        var versions = new ChangeVersions();
        var cache = Create(versions);
        var reads = 0;
        Task<Value> Read(IServiceProvider _, CancellationToken __)
        {
            reads++;
            if (reads == 1)
            {
                // Another request saves a patient while this read is running.
                versions.Bump(typeof(Patient));
            }

            return Task.FromResult(new Value(reads));
        }

        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);

        await Assert.That(reads).IsEqualTo(2);
    }

    [Test]
    public async Task AFailedRead_IsNotCached()
    {
        var cache = Create(new ChangeVersions());
        var reads = 0;
        Task<Value> Read(IServiceProvider _, CancellationToken __) =>
            ++reads == 1
                ? Task.FromException<Value>(new InvalidOperationException("database down"))
                : Task.FromResult(new Value(reads));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default)
        );
        var value = await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);

        await Assert.That(value.Read).IsEqualTo(2);
    }

    [Test]
    public async Task ZeroTtl_ReadsEveryTime()
    {
        var cache = Create(new ChangeVersions(), TimeSpan.Zero);
        var reads = 0;
        Task<Value> Read(IServiceProvider _, CancellationToken __) => Task.FromResult(new Value(++reads));

        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);
        await cache.GetOrReadAsync("patients", [typeof(Patient)], Scopes, Read, default);

        await Assert.That(reads).IsEqualTo(2);
    }
}
