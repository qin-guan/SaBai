using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Telemetry;

namespace SaBai.API.Push;

/// <summary>How many of a notification's devices were reached.</summary>
/// <param name="Removed">Devices dropped because their subscription no longer exists.</param>
public sealed record PushResult(int Sent, int Removed, int Failed);

/// <summary>
/// Tells staff about something: keeps it in their inbox (<see cref="StaffNotification"/>) and
/// sends it to their devices, forgetting devices that are gone.
/// </summary>
public sealed class PushNotifier(
    AppDbContext db,
    PushSender sender,
    IOptions<PushSettings> settings,
    ILogger<PushNotifier> logger
)
{
    /// <summary>
    /// Tells every staff user holding <paramref name="role"/>: saves the notification in each
    /// one's inbox (whether or not push is set up), then pushes it to their devices when push
    /// is configured. Never throws: a failed notification must not fail the request that
    /// triggered it.
    /// </summary>
    public async Task NotifyRoleAsync(
        string role,
        StaffNotificationKind kind,
        PushNotification notification,
        CancellationToken ct
    )
    {
        List<Guid> userIds;
        try
        {
            userIds = await (
                from ur in db.UserRoles
                join r in db.Roles on ur.RoleId equals r.Id
                where r.Name == role
                select ur.UserId
            )
                .Distinct()
                .ToListAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not find who holds role {Role}", role);
            return;
        }

        try
        {
            await RecordAsync(userIds, kind, notification, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The push can still go out.
            logger.LogWarning(ex, "Could not save notifications for role {Role}", role);
        }

        if (!settings.Value.IsEnabled || userIds.Count == 0)
        {
            return;
        }

        try
        {
            await NotifyAsync(
                db.PushSubscriptions.Where(x => userIds.Contains(x.StaffUserId)),
                notification,
                ct
            );
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not notify role {Role}", role);
        }
    }

    /// <summary>Saves one inbox row per user. On failure the rows are dropped from the context.</summary>
    private async Task RecordAsync(
        IReadOnlyCollection<Guid> userIds,
        StaffNotificationKind kind,
        PushNotification notification,
        CancellationToken ct
    )
    {
        if (userIds.Count == 0)
        {
            return;
        }

        var now = DateTimeOffset.UtcNow;
        var rows = userIds
            .Select(id => new StaffNotification
            {
                StaffUserId = id,
                Kind = kind,
                Title = Truncate(notification.Title, StaffNotification.MaxTitleLength)!,
                Body = Truncate(notification.Body, StaffNotification.MaxBodyLength),
                Url = notification.Url is { Length: <= StaffNotification.MaxUrlLength } url ? url : null,
                CreatedAt = now,
            })
            .ToList();
        db.StaffNotifications.AddRange(rows);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            // Leave the caller's context as it was, so its next save does not retry these.
            foreach (var row in rows)
            {
                db.Entry(row).State = EntityState.Detached;
            }

            throw;
        }
    }

    private static string? Truncate(string? text, int max) =>
        text is null || text.Length <= max ? text : text[..(max - 1)] + "…";

    /// <summary>Notifies every device of one staff user.</summary>
    public Task<PushResult> NotifyUserAsync(
        Guid staffUserId,
        PushNotification notification,
        CancellationToken ct
    ) => NotifyAsync(db.PushSubscriptions.Where(x => x.StaffUserId == staffUserId), notification, ct);

    /// <summary>Notifies every device of every staff user.</summary>
    public Task<PushResult> NotifyEveryoneAsync(PushNotification notification, CancellationToken ct) =>
        NotifyAsync(db.PushSubscriptions, notification, ct);

    private async Task<PushResult> NotifyAsync(
        IQueryable<StaffPushSubscription> query,
        PushNotification notification,
        CancellationToken ct
    )
    {
        var subscriptions = await query.ToListAsync(ct);
        var outcomes = await Task.WhenAll(
            subscriptions.Select(x => sender.SendAsync(x, notification, ct))
        );

        var gone = subscriptions.Where((_, i) => outcomes[i] == PushOutcome.Gone).ToList();
        if (gone.Count > 0)
        {
            db.PushSubscriptions.RemoveRange(gone);
            await db.SaveChangesAsync(ct);
        }

        var sent = outcomes.Count(x => x == PushOutcome.Sent);
        var failed = outcomes.Count(x => x == PushOutcome.Failed);
        SaBaiMetrics.PushDelivery("sent", sent);
        SaBaiMetrics.PushDelivery("gone", gone.Count);
        SaBaiMetrics.PushDelivery("failed", failed);
        return new PushResult(sent, gone.Count, failed);
    }
}
