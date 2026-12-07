using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralRuns.Create.Post;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Post("/referral-runs");
        Roles(StaffRoles.PatientNavigation);
        Summary(s => s.Summary = "Add a single referral run, for a time other than the defaults");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var run = await db.ReferralRuns.FindExistingAsync(req.Id, ct);
        if (run is null)
        {
            if (await db.ReferralRuns.AnyAsync(x => x.Date == req.Date && x.Time == req.Time, ct))
            {
                throw new ConflictException(ReferralRunRules.DuplicateMessage);
            }

            var now = DateTimeOffset.UtcNow;
            run = new ReferralRun
            {
                Id = req.Id ?? Guid.CreateVersion7(),
                Date = req.Date,
                Time = req.Time,
                IsAcceptingNewReferrals = req.IsAcceptingNewReferrals,
                CreatedAt = now,
                UpdatedAt = now,
            };
            db.ReferralRuns.Add(run);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ReferralRunRules.IsUniqueViolation(ex))
            {
                throw new ConflictException(ReferralRunRules.DuplicateMessage);
            }
        }

        var count = await db.Referrals.CountAsync(x => x.ReferralRunId == run.Id, ct);
        await Send.ResponseAsync(
            new Response(
                run.Id,
                run.Date,
                run.Time,
                run.IsAcceptingNewReferrals,
                count,
                run.CreatedAt,
                run.UpdatedAt
            ),
            StatusCodes.Status201Created,
            ct
        );
    }
}
