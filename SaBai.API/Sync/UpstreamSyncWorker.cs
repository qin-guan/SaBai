using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using SaBai.API.Data;
using SaBai.API.Telemetry;

namespace SaBai.API.Sync;

/// <summary>
/// Sends the outbox to the legacy Supabase database, in order, as soon as changes are queued. A
/// row that cannot be written stays queued and is retried with growing delays; it never blocks
/// the others, and never fails the clinic request that made the change.
/// </summary>
public sealed class UpstreamSyncWorker(
    IServiceScopeFactory scopes,
    SyncSignal signal,
    IOptions<UpstreamSyncOptions> options,
    TimeProvider clock,
    ILogger<UpstreamSyncWorker> logger
) : BackgroundService
{
    /// <summary>Held while draining so that only one API instance writes upstream at a time.</summary>
    private const long AdvisoryLockKey = 0x5ABA15C;

    private readonly UpstreamSyncOptions _options = options.Value;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.IsActive)
        {
            return;
        }

        await using var upstream = NpgsqlDataSource.Create(_options.ConnectionString!);
        logger.LogInformation("Writing changes back to the upstream database");
        var failedRounds = 0;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var progress = await DrainAsync(upstream, stoppingToken);
                if (progress.Sent > 0 || progress.Failed > 0)
                {
                    logger.LogInformation(
                        "Upstream sync: {Sent} sent, {Failed} failed and left for retry",
                        progress.Sent,
                        progress.Failed
                    );
                }

                failedRounds = 0;
                // More work waiting (a full batch, or rows whose retry time has come): carry on at once.
                if (progress.MoreDue)
                {
                    continue;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                failedRounds++;
                logger.LogError(ex, "Upstream sync round failed; trying again shortly");
                await Task.Delay(
                    TimeSpan.FromSeconds(Math.Min(Math.Pow(2, failedRounds), _options.MaxRetryDelay.TotalSeconds)),
                    stoppingToken
                );
                continue;
            }

            try
            {
                await signal.WaitAsync(_options.PollInterval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private readonly record struct Progress(int Sent, int Failed, bool MoreDue);

    private async Task<Progress> DrainAsync(NpgsqlDataSource upstream, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await db.Database.OpenConnectionAsync(ct);
        try
        {
            var locked = await db
                .Database.SqlQuery<bool>($"SELECT pg_try_advisory_lock({AdvisoryLockKey}) AS \"Value\"")
                .SingleAsync(ct);
            if (!locked)
            {
                return new Progress(0, 0, false);
            }

            try
            {
                return await SendBatchAsync(db, upstream, ct);
            }
            finally
            {
                await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_unlock({AdvisoryLockKey})", CancellationToken.None);
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    private async Task<Progress> SendBatchAsync(AppDbContext db, NpgsqlDataSource upstream, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var batch = await db
            .Set<SyncOutboxEntry>()
            .Where(x => x.NextAttemptAt <= now)
            .OrderBy(x => x.Seq)
            .Take(_options.BatchSize)
            .ToListAsync(ct);
        if (batch.Count == 0)
        {
            return new Progress(0, 0, false);
        }

        var timer = SaBaiMetrics.StartTimer();
        // Several changes to one row are sent once, as the row is now (or its deletion).
        var groups = batch
            .GroupBy(x => (x.EntityType, x.EntityId))
            .Select(g => g.ToList())
            .ToList();
        int sent = 0,
            failed = 0;
        foreach (var group in groups)
        {
            var last = group[^1];
            try
            {
                await SendAsync(db, upstream, last, ct);
                db.Set<SyncOutboxEntry>().RemoveRange(group);
                await db.SaveChangesAsync(ct);
                sent++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failed++;
                logger.LogWarning(ex, "Could not send {Type} {Id} upstream", last.EntityType, last.EntityId);
                Reschedule(db, group, ex);
                await db.SaveChangesAsync(ct);
            }
        }

        SaBaiMetrics.SyncBatchCompleted(timer.Elapsed, sent, failed);
        return new Progress(sent, failed, batch.Count >= _options.BatchSize && failed == 0);
    }

    private async Task SendAsync(AppDbContext db, NpgsqlDataSource upstream, SyncOutboxEntry entry, CancellationToken ct)
    {
        var sync = UpstreamTables.ByEntityType[entry.EntityType];
        await using var connection = await upstream.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var session = new UpstreamSession(db, connection, transaction);
        if (entry.IsDelete)
        {
            await session.DeleteAsync(sync, entry.EntityId);
        }
        else
        {
            await session.UpsertAsync(sync, entry.EntityId);
        }

        await transaction.CommitAsync(ct);
    }

    private void Reschedule(AppDbContext db, List<SyncOutboxEntry> group, Exception ex)
    {
        var message = ex.GetBaseException().Message;
        foreach (var entry in group)
        {
            entry.Attempts++;
            entry.LastError = message.Length > 1000 ? message[..1000] : message;
            var delay = TimeSpan.FromSeconds(Math.Min(Math.Pow(2, entry.Attempts), _options.MaxRetryDelay.TotalSeconds));
            entry.NextAttemptAt = clock.GetUtcNow() + delay;
        }
    }
}
