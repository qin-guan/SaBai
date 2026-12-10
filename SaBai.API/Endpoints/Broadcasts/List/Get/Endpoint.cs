using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Endpoints.Broadcasts.Attachments;

namespace SaBai.API.Endpoints.Broadcasts.List.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, List<Response>>
{
    public override void Configure()
    {
        Get("/broadcasts");
        Roles(StaffRoles.Authenticated);
        Summary(s => s.Summary = "List broadcasts, newest first");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var query = db.Broadcasts.AsNoTracking().AsQueryable();
        if (req.Since is Guid since)
        {
            query = query.Where(x => x.Id.CompareTo(since) > 0);
        }

        var ordered = query.OrderByDescending(x => x.Id);

        // With Since, return every newer row. A limit would keep only the newest ones, and a
        // client that moves Since past them would never get the rest.
        var page = req.Since is null ? ordered.Take(req.Limit ?? Request.DefaultLimit) : ordered;

        var broadcasts = await page
            .Select(x => new Response(
                x.Id,
                x.Title,
                x.Body,
                x.Severity,
                x.CreatedBy,
                x.CreatedAt,
                x.PublishedAt,
                x.Attempts,
                db.Users.Where(u => u.Email == x.CreatedBy || u.UserName == x.CreatedBy)
                    .Select(u => u.Nickname)
                    .FirstOrDefault(),
                x.Attachments.OrderBy(a => a.Id)
                    .Select(a => new AttachmentResponse(a.Id, a.FileName, a.ContentType, a.SizeBytes))
                    .ToList()
            ))
            .ToListAsync(ct);

        await Send.OkAsync(broadcasts, ct);
    }
}
