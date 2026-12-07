using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralRuns.Update.Put;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Put("/referral-runs/{Id}");
        Roles(StaffRoles.PatientNavigation);
        Summary(s =>
            s.Summary = "Update a referral run, for example to stop it accepting new referrals"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var run = await db.ReferralRuns.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral run was not found.",
            ct
        );

        if (!ReferralRunRules.IsAllowedDate(req.Date, run.Date))
        {
            throw new BadRequestException(ReferralRunRules.PastDateMessage);
        }

        if (
            await db.ReferralRuns.AnyAsync(
                x => x.Id != run.Id && x.Date == req.Date && x.Time == req.Time,
                ct
            )
        )
        {
            throw new ConflictException(ReferralRunRules.DuplicateMessage);
        }

        run.Date = req.Date;
        run.Time = req.Time;
        run.IsAcceptingNewReferrals = req.IsAcceptingNewReferrals;

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ReferralRunRules.IsUniqueViolation(ex))
        {
            throw new ConflictException(ReferralRunRules.DuplicateMessage);
        }

        var count = await db.Referrals.CountAsync(x => x.ReferralRunId == run.Id, ct);
        await Send.OkAsync(
            new Response(
                run.Id,
                run.Date,
                run.Time,
                run.IsAcceptingNewReferrals,
                count,
                run.CreatedAt,
                run.UpdatedAt
            ),
            ct
        );
    }
}
