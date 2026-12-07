using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.ReferralRuns.Delete.Delete;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    public override void Configure()
    {
        Delete("/referral-runs/{Id}");
        Roles(StaffRoles.PatientNavigation);
        Summary(s => s.Summary = "Delete a referral run that has no referrals scheduled on it");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var run = await db.ReferralRuns.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral run was not found.",
            ct
        );

        if (await db.Referrals.AnyAsync(x => x.ReferralRunId == run.Id, ct))
        {
            throw new ConflictException(
                "This run still has referrals scheduled on it. Stop it accepting new referrals instead."
            );
        }

        db.ReferralRuns.Remove(run);
        await db.SaveChangesAsync(ct);
        await Send.NoContentAsync(ct);
    }
}
