using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Referrals.UpdateDetails.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Get.Response>
{
    public override void Configure()
    {
        Patch("/referrals/{Id}/details");
        // Medical: referral roles. Dental: dental roles (checked once the kind is known).
        Roles([.. StaffRoles.ReferralWork, .. StaffRoles.DentalWork]);
        Summary(s =>
            s.Summary =
                "Update only what a referral is for, its notes, priority and recommended facility"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var referral = await db.Referrals.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral was not found.",
            ct
        );
        if (!ReferralProjection.MayAccess(User, referral.Kind, write: true))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }

        referral.ReferredFor = req.ReferredFor.Trim();
        referral.ReferralNotes = string.IsNullOrWhiteSpace(req.ReferralNotes)
            ? null
            : req.ReferralNotes.Trim();
        referral.Priority = req.Priority;
        referral.RecommendedFacility = string.IsNullOrWhiteSpace(req.RecommendedFacility)
            ? null
            : req.RecommendedFacility.Trim();
        await db.SaveChangesAsync(ct);

        var updated = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == referral.Id)
            .Select(ReferralProjection.ToGet)
            .FirstAsync(ct);

        await Send.OkAsync(updated, ct);
    }
}
