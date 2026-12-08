using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.UpdateBooth.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Get.Response>
{
    public override void Configure()
    {
        Patch("/referrals/{Id}/booth");
        Roles(StaffRoles.ReferralWork);
        Summary(s =>
            s.Summary = "Update only the referral booth fields, preventing overwrites of party or money sections"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var referral = await db.Referrals.FirstOrNotFoundAsync(
            x => x.Id == req.Id,
            "Referral was not found.",
            ct
        );

        if (req.ReferredToId is Guid partnerId
            && !await db.ReferralPartners.AnyAsync(x => x.Id == partnerId, ct))
        {
            throw new NotFoundException("Referral partner was not found.");
        }

        if (req.MemberInChargeId is Guid memberId
            && !await db.Users.AnyAsync(x => x.Id == memberId, ct))
        {
            throw new NotFoundException("Staff member in charge was not found.");
        }

        referral.ReferredToId = req.ReferredToId;
        referral.MemberInChargeId = req.MemberInChargeId;
        referral.GuardiansContacted = req.GuardiansContacted;
        referral.ClassOfService = req.ClassOfService;
        referral.DescriptionOfService = NormalizeText(req.DescriptionOfService);
        referral.PatientSummaryFromScreening = NormalizeText(req.PatientSummaryFromScreening);
        referral.RemarksAtBooth = NormalizeText(req.RemarksAtBooth);

        await db.SaveChangesAsync(ct);

        var updated = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == referral.Id)
            .Select(ReferralProjection.ToGet)
            .FirstAsync(ct);

        await Send.OkAsync(updated, ct);
    }

    private static string? NormalizeText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
