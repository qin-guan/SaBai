using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SaBai.API.Domain;

namespace SaBai.API.Sync;

/// <summary>Wakes the sync worker when changes were queued, so they reach upstream within moments.</summary>
public sealed class SyncSignal
{
    private readonly SemaphoreSlim _signal = new(0, 1);

    public void Pulse()
    {
        try
        {
            _signal.Release();
        }
        catch (SemaphoreFullException)
        {
            // Already signalled.
        }
    }

    public Task<bool> WaitAsync(TimeSpan timeout, CancellationToken ct) => _signal.WaitAsync(timeout, ct);
}

/// <summary>
/// Queues every created, changed or deleted row of a synced type as a <see cref="SyncOutboxEntry"/>
/// in the same <c>SaveChanges</c> (so the same transaction) as the change itself.
/// </summary>
public sealed class SyncOutboxInterceptor(SyncSignal signal, TimeProvider clock, bool enabled) : SaveChangesInterceptor
{
    private readonly ConditionalWeakTable<DbContext, object> _queued = new();

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Capture(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default
    )
    {
        Capture(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        Pulse(eventData.Context);
        return result;
    }

    public override ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default
    )
    {
        Pulse(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData)
    {
        if (eventData.Context is { } context)
        {
            _queued.Remove(context);
        }
    }

    private void Pulse(DbContext? context)
    {
        if (context is not null && _queued.Remove(context))
        {
            signal.Pulse();
        }
    }

    private void Capture(DbContext? context)
    {
        if (!enabled || context is null)
        {
            return;
        }

        context.ChangeTracker.DetectChanges();
        var seen = new HashSet<(string Type, Guid Id, bool Delete)>();
        var now = clock.GetUtcNow();
        foreach (var entry in context.ChangeTracker.Entries().ToList())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
            {
                continue;
            }

            var deleted = entry.State == EntityState.Deleted;
            (string Type, Guid Id, bool Delete)? change = entry.Entity switch
            {
                // Rows that upstream stores inside another row's tables: a change to one rewrites the owner.
                OrderAllocation allocation => (nameof(Order), allocation.OrderId, false),
                DentalAttachment attachment => (nameof(DentalConsult), attachment.DentalConsultId, false),
                // A dental referral lives in the referral columns of its dental row, so a change to it
                // (even a delete) rewrites that row rather than writing a row of its own.
                Referral { Kind: ReferralKind.Dental } dental when dental.DentalConsultId is { } dentalId =>
                    (nameof(DentalConsult), dentalId, false),
                var other when UpstreamTables.IsSynced(other.GetType()) =>
                    (other.GetType().Name, (Guid)entry.Property("Id").CurrentValue!, deleted),
                _ => null,
            };

            if (change is { } c && seen.Add(c))
            {
                context.Add(
                    new SyncOutboxEntry
                    {
                        EntityType = c.Type,
                        EntityId = c.Id,
                        IsDelete = c.Delete,
                        CreatedAt = now,
                        NextAttemptAt = now,
                    }
                );
                _queued.AddOrUpdate(context, this);
            }
        }
    }
}
