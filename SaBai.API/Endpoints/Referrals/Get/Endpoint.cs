using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/referrals/{Id}");
        // Dental staff read dental referrals only; the kind is checked once it is loaded.
        Roles([.. StaffRoles.ReferralWork, .. StaffRoles.DentalWork]);
        Summary(s => s.Summary = "Get a referral (medical or dental)");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var referral = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == req.Id)
            .Select(ReferralProjection.ToGet)
            .FirstOrDefaultAsync(ct);
        if (referral is null)
        {
            throw new NotFoundException("Referral was not found.");
        }

        if (!ReferralProjection.MayAccess(User, referral.Kind, write: false))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }

        await Send.OkAsync(referral, ct);
    }
}
