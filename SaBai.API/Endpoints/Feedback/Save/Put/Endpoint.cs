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
            s.Summary = "Rate something just done in the app";
            s.Description =
                "Stores a 1 to 5 rating of an action (saving vitals, dispensing an order…) with an "
                + "optional comment. The id is chosen by the device: sending it again updates the "
                + "same rating, which is how a comment is added after the rating. Only the person "
                + "who gave a rating can change it.";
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
