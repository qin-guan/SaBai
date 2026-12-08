using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Hybrid;
using SaBai.API.Caching;
using SaBai.API.Data;

namespace SaBai.Tests.Caching;

/// <summary>
/// <see cref="SharedReads"/> and <see cref="CacheInvalidation"/> against a real
/// <see cref="HybridCache"/>, without the API.
/// </summary>
public sealed class CacheInvalidationTests
{
    private sealed class Patient;

    private sealed class Village;

    private static (SharedReads Reads, CacheInvalidation Invalidation) Create()
    {
        // The DbContext is never used (the reads below ignore it), so it never connects.
        var services = new ServiceCollection()
            .AddDbContext<AppDbContext>(o => o.UseNpgsql("Host=unused"))
            .AddSingleton<CacheInvalidation>()
            .AddSingleton<SharedReads>()
            .AddHybridCache()
            .Services.BuildServiceProvider();
        return (services.GetRequiredService<SharedReads>(), services.GetRequiredService<CacheInvalidation>());
    }

    private static ValueTask<int> ReadAsync(SharedReads reads, Func<Task<int>> read) =>
        reads.GetOrReadAsync("patients", [typeof(Patient)], (_, _) => read(), default);

    [Test]
    public async Task AWriteToADependency_InvalidatesTheRead_AndOtherWritesDoNot()
    {
        var (reads, invalidation) = Create();
        var count = 0;
        Task<int> Read() => Task.FromResult(++count);

        await ReadAsync(reads, Read);
        await ReadAsync(reads, Read);
        await Assert.That(count).IsEqualTo(1);

        await invalidation.InvalidateAsync([typeof(Village)]);
        await ReadAsync(reads, Read);
        await Assert.That(count).IsEqualTo(1);

        await invalidation.InvalidateAsync([typeof(Patient)]);
        await Assert.That(await ReadAsync(reads, Read)).IsEqualTo(2);
        await Assert.That(await ReadAsync(reads, Read)).IsEqualTo(2);
    }

    [Test]
    public async Task AWriteDuringARead_IsReadAgainByTheNextRequest()
    {
        var (reads, invalidation) = Create();
        var count = 0;

        // Another request saves a patient while this read is running.
        await ReadAsync(
            reads,
            async () =>
            {
                var read = ++count;
                await invalidation.InvalidateAsync([typeof(Patient)]);
                return read;
            }
        );

        await Assert.That(await ReadAsync(reads, () => Task.FromResult(++count))).IsEqualTo(2);
    }

    [Test]
    public async Task ARequestAfterAWrite_DoesNotJoinAReadStartedBeforeIt()
    {
        var (reads, invalidation) = Create();
        var count = 0;
        var gate = new TaskCompletionSource();

        var before = ReadAsync(
                reads,
                async () =>
                {
                    var read = ++count;
                    await gate.Task;
                    return read;
                }
            )
            .AsTask();
        await invalidation.InvalidateAsync([typeof(Patient)]);
        var after = await ReadAsync(reads, () => Task.FromResult(++count));
        gate.SetResult();

        await Assert.That(await before).IsEqualTo(1);
        await Assert.That(after).IsEqualTo(2);
    }

    [Test]
    public async Task ConcurrentMisses_ShareOneRead()
    {
        var (reads, _) = Create();
        var count = 0;
        var gate = new TaskCompletionSource();
        async Task<int> SlowRead()
        {
            Interlocked.Increment(ref count);
            await gate.Task;
            return count;
        }

        var waiting = Enumerable.Range(0, 20).Select(_ => ReadAsync(reads, SlowRead).AsTask()).ToList();
        gate.SetResult();
        await Task.WhenAll(waiting);

        await Assert.That(count).IsEqualTo(1);
    }
}
