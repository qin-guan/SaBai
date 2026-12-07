using System.Collections.Concurrent;
using System.Data.Common;
using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;

namespace SaBai.API.Caching;

/// <summary>
/// A counter per entity type, raised whenever rows of that type are written through
/// <see cref="Data.AppDbContext"/>. <see cref="SharedReadCache"/> keys its entries on the
/// counters of the types a read depends on, so a write makes every read of that type miss
/// the cache and go to the database again.
/// </summary>
/// <remarks>
/// The counters live in this process. Writes made elsewhere (another API instance, the
/// importer, a SQL console) are not seen; cached reads then catch up when their entry
/// expires (<see cref="CachingOptions.SharedReadTtl"/>).
/// </remarks>
public sealed class ChangeVersions
{
    private readonly ConcurrentDictionary<Type, long> _versions = new();

    /// <summary>Records that rows of these types changed.</summary>
    public void Bump(params IEnumerable<Type> types)
    {
        foreach (var type in types)
        {
            _versions.AddOrUpdate(type, 1, (_, version) => version + 1);
        }
    }

    /// <summary>A value that changes whenever rows of any of <paramref name="types"/> change.</summary>
    public string Stamp(IReadOnlyList<Type> types)
    {
        var parts = new long[types.Count];
        for (var i = 0; i < types.Count; i++)
        {
            parts[i] = _versions.GetValueOrDefault(types[i]);
        }

        return string.Join('.', parts);
    }
}

/// <summary>
/// Raises <see cref="ChangeVersions"/> for every entity type a <c>SaveChanges</c> wrote, once
/// the write has been saved, and again when an explicit transaction around it commits (until
/// then other connections still read the old rows, and may have cached them).
/// </summary>
public sealed class ChangeVersionInterceptor(ChangeVersions versions)
    : ISaveChangesInterceptor,
        IDbTransactionInterceptor
{
    /// <summary>Types written by the <c>SaveChanges</c> in progress.</summary>
    private readonly ConditionalWeakTable<DbContext, HashSet<Type>> _saving = new();

    /// <summary>Types written inside an explicit transaction that has not ended yet.</summary>
    private readonly ConditionalWeakTable<DbTransaction, HashSet<Type>> _inTransaction = new();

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
        Saved(eventData.Context);
        return result;
    }

    public ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default
    )
    {
        Saved(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public void SaveChangesFailed(DbContextErrorEventData eventData)
    {
        // Rows may have been written before the failure (several statements without a
        // transaction), so treat them as changed rather than risk serving stale reads.
        Saved(eventData.Context);
    }

    public Task SaveChangesFailedAsync(
        DbContextErrorEventData eventData,
        CancellationToken cancellationToken = default
    )
    {
        SaveChangesFailed(eventData);
        return Task.CompletedTask;
    }

    public void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData) =>
        Ended(transaction);

    public Task TransactionCommittedAsync(
        DbTransaction transaction,
        TransactionEndEventData eventData,
        CancellationToken cancellationToken = default
    )
    {
        Ended(transaction);
        return Task.CompletedTask;
    }

    public void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData) =>
        Ended(transaction);

    public Task TransactionRolledBackAsync(
        DbTransaction transaction,
        TransactionEndEventData eventData,
        CancellationToken cancellationToken = default
    )
    {
        Ended(transaction);
        return Task.CompletedTask;
    }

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

    private void Saved(DbContext? context)
    {
        if (context is null || !_saving.TryGetValue(context, out var types))
        {
            return;
        }

        _saving.Remove(context);
        versions.Bump(types);

        if (context.Database.CurrentTransaction?.GetDbTransaction() is { } transaction)
        {
            var pending = _inTransaction.GetOrCreateValue(transaction);
            lock (pending)
            {
                pending.UnionWith(types);
            }
        }
    }

    private void Ended(DbTransaction transaction)
    {
        if (_inTransaction.TryGetValue(transaction, out var types))
        {
            _inTransaction.Remove(transaction);
            versions.Bump(types);
        }
    }
}
