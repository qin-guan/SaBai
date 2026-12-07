using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralRuns.CreateDay.Post;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, List<Response>>
{
    public override void Configure()
    {
        Post("/referral-runs/days");
        Roles(StaffRoles.PatientNavigation);
        Summary(s =>
            s.Summary =
                "Add a clinic day: one run at each default time (09:00 and 13:00). Times that already have a run are skipped; 409 when none are left to add"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var taken = await db
            .ReferralRuns.AsNoTracking()
            .Where(x => x.Date == req.Date)
            .Select(x => x.Time)
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        var created = ReferralRun
            .DefaultTimes.Where(time => !taken.Contains(time))
            .Select(time => new ReferralRun
            {
                Date = req.Date,
                Time = time,
                CreatedAt = now,
                UpdatedAt = now,
            })
            .ToList();
        if (created.Count == 0)
        {
            throw new ConflictException("This day already has all of its runs.");
        }

        db.ReferralRuns.AddRange(created);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ReferralRunRules.IsUniqueViolation(ex))
        {
            throw new ConflictException(ReferralRunRules.DuplicateMessage);
        }

        await Send.ResponseAsync(
            [
                .. created
                    .OrderBy(x => x.Time)
                    .Select(x => new Response(
                        x.Id,
                        x.Date,
                        x.Time,
                        x.IsAcceptingNewReferrals,
                        0,
                        x.CreatedAt,
                        x.UpdatedAt
                    )),
            ],
            StatusCodes.Status201Created,
            ct
        );
    }
}
