using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Notifications.List.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/notifications");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "List your notifications, newest first");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var mine = db.StaffNotifications.AsNoTracking().Where(x => x.StaffUserId == User.Id());
        var page = mine;
        if (req.Before is Guid before)
        {
            page = page.Where(x => x.Id.CompareTo(before) < 0);
        }

        var limit = req.Limit ?? Request.DefaultLimit;
        // One extra row says whether there is another page.
        var items = await page
            .OrderByDescending(x => x.Id)
            .Take(limit + 1)
            .Select(x => new NotificationItem(
                x.Id,
                x.Kind,
                x.Title,
                x.Body,
                x.Url,
                x.CreatedAt,
                x.ReadAt
            ))
            .ToListAsync(ct);
        var unread = await mine.CountAsync(x => x.ReadAt == null, ct);

        var hasMore = items.Count > limit;
        await Send.OkAsync(new Response(hasMore ? items[..limit] : items, unread, hasMore), ct);
    }
}
