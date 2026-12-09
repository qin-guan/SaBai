using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Feedback.List.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/feedback");
        Roles(StaffRoles.FeedbackRead);
        Summary(s =>
        {
            s.Summary = "Staff ratings of clinical actions";
            s.Description =
                "Per-action counts and averages, plus the newest ratings and their comments.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var query = db.FeedbackEntries.AsNoTracking().AsQueryable();
        if (req.From is { } from)
        {
            var start = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
            query = query.Where(x => x.CreatedAt >= start);
        }

        var rows = await query
            .Select(x => new { x.Action, x.Rating, HasComment = x.Comment != null })
            .ToListAsync(ct);
        var entries = await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(req.Limit ?? Request.DefaultLimit)
            .Select(x => new Entry(x.Id, x.Action, x.Rating, x.Comment, x.CreatedBy, x.CreatedAt))
            .ToListAsync(ct);

        await Send.OkAsync(
            new Response(
                rows.Count,
                FeedbackSummary.Summarise(rows.Select(x => (x.Action, x.Rating, x.HasComment))),
                entries
            ),
            ct
        );
    }
}
