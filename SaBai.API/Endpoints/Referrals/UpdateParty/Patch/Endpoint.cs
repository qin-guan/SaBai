using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.UpdateParty.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Get.Response>
{
    public override void Configure()
    {
        Patch("/referrals/{Id}/party");
        Roles(StaffRoles.ReferralWork);
        Summary(s =>
            s.Summary = "Update only the referral party fields, preventing overwrites of booth or money sections"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var referral = await db.Referrals.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral was not found.",
            ct
        );

        if (req.MemberOnRunId is Guid memberId
            && !await db.Users.AnyAsync(x => x.Id == memberId, ct))
        {
            throw new NotFoundException("Staff member on run was not found.");
        }

        referral.MemberOnRunId = req.MemberOnRunId;
        referral.PresentAtReferralParty = req.PresentAtReferralParty;
        referral.ReferralPartyResults = string.IsNullOrWhiteSpace(req.ReferralPartyResults)
            ? null
            : req.ReferralPartyResults.Trim();
        referral.FollowUp = req.FollowUp;
        referral.DoctorsUpdated = req.DoctorsUpdated;

        await db.SaveChangesAsync(ct);

        var updated = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == referral.Id)
            .Select(ReferralProjection.ToGet)
            .FirstAsync(ct);

        await Send.OkAsync(updated, ct);
    }
}
