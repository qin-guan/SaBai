using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.UpdateRun.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Get.Response>
{
    public override void Configure()
    {
        Patch("/referrals/{Id}/run");
        Roles(StaffRoles.ReferralWork);
        Summary(s =>
            s.Summary =
                "Schedule a referral on a run, or unschedule it with null. Only the run changes, so other edits are never overwritten"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var referral = await db.Referrals.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral was not found.",
            ct
        );

        if (req.ReferralRunId is Guid runId && runId != referral.ReferralRunId)
        {
            await ReferralRunRules.EnsureAcceptingAsync(db, runId, ct);
        }

        referral.ReferralRunId = req.ReferralRunId;
        await db.SaveChangesAsync(ct);

        var updated = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == referral.Id)
            .Select(ReferralProjection.ToGet)
            .FirstAsync(ct);

        await Send.OkAsync(updated, ct);
    }
}
