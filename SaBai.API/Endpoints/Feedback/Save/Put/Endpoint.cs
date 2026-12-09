using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using FeedbackEntry = SaBai.API.Domain.Feedback;

namespace SaBai.API.Endpoints.Feedback.Save.Put;

public sealed class Endpoint(AppDbContext db, TimeProvider clock) : Endpoint<Request>
{
    public override void Configure()
    {
        Put("/feedback/{Id}");
        Roles(StaffRoles.Authenticated);
        Summary(s =>
        {
            s.Summary = "Save a staff rating of a clinical action";
            s.Description =
                "Stores a 1–5 rating (1 difficult, 5 straightforward) for an action such as saving "
                + "vitals or dispensing an order, with an optional comment. The device chooses the "
                + "id; sending the same id again updates that rating (used to add a comment). Only "
                + "the author can change a rating.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var comment = string.IsNullOrWhiteSpace(req.Comment) ? null : req.Comment.Trim();
        var existing = await db.FeedbackEntries.FirstOrDefaultAsync(x => x.Id == req.Id, ct);
        if (existing is null)
        {
            db.FeedbackEntries.Add(
                new FeedbackEntry
                {
                    Id = req.Id,
                    Action = req.Action,
                    Rating = req.Rating,
                    Comment = comment,
                    StaffUserId = User.Id(),
                    CreatedBy = User.Email(),
                    CreatedAt = now,
                    UpdatedAt = now,
                }
            );
        }
        else
        {
            if (existing.StaffUserId != User.Id())
            {
                throw new ForbiddenException("This rating was given by someone else.");
            }

            existing.Rating = req.Rating;
            existing.Comment = comment;
            existing.UpdatedAt = now;
        }

        await db.SaveChangesAsync(ct);
        await Send.NoContentAsync(ct);
    }
}
