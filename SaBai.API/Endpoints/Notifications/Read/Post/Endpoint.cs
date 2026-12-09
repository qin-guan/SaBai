using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Notifications.Read.Post;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Post("/notifications/read");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "Mark your notifications read");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var unread = db.StaffNotifications.Where(x =>
            x.StaffUserId == User.Id() && x.ReadAt == null
        );
        if (req.Ids is { } ids)
        {
            unread = unread.Where(x => ids.Contains(x.Id));
        }
        else if (req.UpTo is Guid upTo)
        {
            unread = unread.Where(x => x.Id.CompareTo(upTo) <= 0);
        }

        // Inbox rows are not audited (see AuditInterceptor), so a bulk update loses nothing.
        var now = DateTimeOffset.UtcNow;
        await unread.ExecuteUpdateAsync(s => s.SetProperty(x => x.ReadAt, now), ct);
        await Send.NoContentAsync(ct);
    }
}
