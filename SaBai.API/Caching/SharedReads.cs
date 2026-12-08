using Microsoft.Extensions.Caching.Hybrid;
using SaBai.API.Data;

namespace SaBai.API.Caching;

/// <summary>
/// Large reads that are the same for every staff user (the patient lists, the reference lists),
/// kept in <see cref="HybridCache"/> so that many devices loading the same page cost one database
/// query instead of one each. Concurrent misses share one read.
/// </summary>
public sealed class SharedReads(
    HybridCache cache,
    CacheInvalidation invalidation,
    IServiceScopeFactory scopes
)
{
    /// <summary>
    /// The cached result for <paramref name="key"/>, or the result of <paramref name="read"/>.
    /// <paramref name="dependsOn"/> lists every entity type the read looks at; a write to any of
    /// them removes the entry (<see cref="CacheInvalidationInterceptor"/>).
    /// </summary>
    public ValueTask<T> GetOrReadAsync<T>(
        string key,
        Type[] dependsOn,
        Func<AppDbContext, CancellationToken, Task<T>> read,
        CancellationToken ct
    )
    {
        var tags = CacheTags.For(dependsOn);
        return cache.GetOrCreateAsync(
            // The write counters of the tags are part of the key: see CacheInvalidation.
            $"read:{key}:{invalidation.Generation(tags)}",
            (scopes, read),
            static async (state, token) =>
            {
                // The read may be shared by several requests and outlive the one that started
                // it, so it gets its own scope (and DbContext) rather than the request's.
                await using var scope = state.scopes.CreateAsyncScope();
                return await state.read(scope.ServiceProvider.GetRequiredService<AppDbContext>(), token);
            },
            tags: tags,
            cancellationToken: ct
        );
    }
}
