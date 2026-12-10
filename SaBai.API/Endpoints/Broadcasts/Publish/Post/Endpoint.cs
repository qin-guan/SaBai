using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Endpoints.Broadcasts.Attachments;
using SaBai.API.Push;

namespace SaBai.API.Endpoints.Broadcasts.Publish.Post;

public sealed class Endpoint(
    AppDbContext db,
    PushNotifier notifier,
    BroadcastHub hub,
    IOptions<PushSettings> settings
) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Post("/broadcasts/{Id}/publish");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "Publish a broadcast");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var broadcast = await db.Broadcasts.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Broadcast was not found.",
            ct
        );
        var firstPublish = broadcast.PublishedAt is null;
        if (firstPublish)
        {
            broadcast.PublishedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
        }

        if (settings.Value.IsEnabled)
        {
            await notifier.NotifyEveryoneAsync(
                new PushNotification(
                    broadcast.Title,
                    string.IsNullOrWhiteSpace(broadcast.Body) ? null : broadcast.Body,
                    // Opens the clinic chat over whatever page the app shows first.
                    Url: "/?chat=general",
                    Tag: $"broadcast-{broadcast.Id}"
                ),
                ct
            );
        }

        var response = new Response(
            broadcast.Id,
            broadcast.Title,
            broadcast.Body,
            broadcast.Severity,
            broadcast.CreatedBy,
            broadcast.CreatedAt,
            broadcast.PublishedAt,
            broadcast.Attempts
        );
        if (firstPublish)
        {
            var nickname = await db
                .Users.Where(u => u.Email == broadcast.CreatedBy || u.UserName == broadcast.CreatedBy)
                .Select(u => u.Nickname)
                .FirstOrDefaultAsync(ct);
            var attachments = await db
                .BroadcastAttachments.AsNoTracking()
                .Where(a => a.BroadcastId == broadcast.Id)
                .OrderBy(a => a.Id)
                .Select(a => new AttachmentResponse(a.Id, a.FileName, a.ContentType, a.SizeBytes))
                .ToListAsync(ct);
            hub.Publish(
                new List.Get.Response(
                    broadcast.Id,
                    broadcast.Title,
                    broadcast.Body,
                    broadcast.Severity,
                    broadcast.CreatedBy,
                    broadcast.CreatedAt,
                    broadcast.PublishedAt,
                    broadcast.Attempts,
                    nickname,
                    attachments
                )
            );
        }

        await Send.OkAsync(response, ct);
    }
}
