using System.Collections.Concurrent;
using System.Data.Common;
using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Caching.Hybrid;

namespace SaBai.API.Caching;

/// <summary>
/// Cache tags. Every cached read is tagged with the entity types it reads; a write to one of those
/// types removes it (<see cref="CacheInvalidation"/>).
/// </summary>
public static class CacheTags
{
    public static string For(Type entityType) => $"entity:{entityType.Name}";

    public static string[] For(params ReadOnlySpan<Type> entityTypes)
    {
        var tags = new string[entityTypes.Length];
        for (var i = 0; i < entityTypes.Length; i++)
        {
            tags[i] = For(entityTypes[i]);
        }

        return tags;
    }
}

/// <summary>Invalidates cached reads of entity types that were written.</summary>
/// <remarks>
/// Each tag has a counter that a write raises, and <see cref="SharedReads"/> puts the counters of
/// a read's tags in its cache key. A request after a write therefore uses a new key: it neither
/// finds an entry read before the write nor joins a read of the old key still in flight (which
/// HybridCache would otherwise hand it, and keep, even after the tag was removed). Removing the
/// tag as well frees the old entries' memory at once instead of when they expire.
/// </remarks>
public sealed class CacheInvalidation(HybridCache cache)
{
    private readonly ConcurrentDictionary<string, long> _invalidations = new();

    /// <summary>A number that grows whenever any of these tags is invalidated.</summary>
    public long Generation(IReadOnlyList<string> tags)
    {
        long generation = 0;
        foreach (var tag in tags)
        {
            generation += _invalidations.GetValueOrDefault(tag);
        }

        return generation;
    }

    /// <summary>Invalidates every cached read tagged with these types.</summary>
    public async Task InvalidateAsync(IReadOnlyCollection<Type> entityTypes)
    {
        if (entityTypes.Count == 0)
        {
            return;
        }

        var tags = entityTypes.Select(CacheTags.For).ToArray();
        foreach (var tag in tags)
        {
            _invalidations.AddOrUpdate(tag, 1, (_, count) => count + 1);
        }

        await cache.RemoveByTagAsync(tags);
    }
}

/// <summary>
/// Calls <see cref="CacheInvalidation"/> for every entity type a <c>SaveChanges</c> wrote, once it
/// is saved, and again when an explicit transaction around it commits (until then other
/// connections still read the old rows, and may have cached them).
/// </summary>
/// <remarks>
/// The interceptor is created before the service provider (the DbContext options need it), so
/// <see cref="Use"/> connects it once the app is built. Saves before that (startup migrations and
/// seeding) have nothing cached to invalidate.
/// </remarks>
public sealed class CacheInvalidationInterceptor : ISaveChangesInterceptor, IDbTransactionInterceptor
{
    private CacheInvalidation? _invalidation;

    /// <summary>Types written by the <c>SaveChanges</c> in progress.</summary>
    private readonly ConditionalWeakTable<DbContext, HashSet<Type>> _saving = new();

    /// <summary>Types written inside an explicit transaction that has not ended yet.</summary>
    private readonly ConditionalWeakTable<DbTransaction, HashSet<Type>> _inTransaction = new();

    public void Use(CacheInvalidation invalidation) => _invalidation = invalidation;

    public InterceptionResult<int> SavingChanges(
        DbContextEventData eventData,
        InterceptionResult<int> result
    )
    {
        Capture(eventData.Context);
        return result;
    }

    public ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default
    )
    {
        Capture(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        Saved(eventData.Context).GetAwaiter().GetResult();
        return result;
    }

    public async ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default
    )
    {
        await Saved(eventData.Context);
        return result;
    }

    // Rows may have been written before a failure (several statements without a transaction),
    // so they are treated as changed rather than risk serving stale reads.
    public void SaveChangesFailed(DbContextErrorEventData eventData) =>
        Saved(eventData.Context).GetAwaiter().GetResult();

    public Task SaveChangesFailedAsync(
        DbContextErrorEventData eventData,
        CancellationToken cancellationToken = default
    ) => Saved(eventData.Context);

    public void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData) =>
        Ended(transaction).GetAwaiter().GetResult();

    public Task TransactionCommittedAsync(
        DbTransaction transaction,
        TransactionEndEventData eventData,
        CancellationToken cancellationToken = default
    ) => Ended(transaction);

    public void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData) =>
        Ended(transaction).GetAwaiter().GetResult();

    public Task TransactionRolledBackAsync(
        DbTransaction transaction,
        TransactionEndEventData eventData,
        CancellationToken cancellationToken = default
    ) => Ended(transaction);

    private void Capture(DbContext? context)
    {
        if (context is null)
        {
            return;
        }

        var types = new HashSet<Type>();
        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
            {
                continue;
            }

            // An owned type's columns live in (and are read through) its owner.
            var entityType = entry.Metadata;
            while (entityType.FindOwnership() is { } ownership)
            {
                entityType = ownership.PrincipalEntityType;
            }

            types.Add(entityType.ClrType);
        }

        if (types.Count > 0)
        {
            _saving.AddOrUpdate(context, types);
        }
    }

    private async Task Saved(DbContext? context)
    {
        if (context is null || !_saving.TryGetValue(context, out var types))
        {
            return;
        }

        _saving.Remove(context);
        if (context.Database.CurrentTransaction?.GetDbTransaction() is { } transaction)
        {
            var pending = _inTransaction.GetOrCreateValue(transaction);
            lock (pending)
            {
                pending.UnionWith(types);
            }
        }

        if (_invalidation is not null)
        {
            await _invalidation.InvalidateAsync(types);
        }
    }

    private async Task Ended(DbTransaction transaction)
    {
        if (_inTransaction.TryGetValue(transaction, out var types))
        {
            _inTransaction.Remove(transaction);
            if (_invalidation is not null)
            {
                await _invalidation.InvalidateAsync(types);
            }
        }
    }
}
