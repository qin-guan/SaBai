using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using ListResponse = SaBai.API.Endpoints.Referrals.ListByConsult.Get.Response;

namespace SaBai.API.Endpoints.Dental.Referrals.List.Get;

public sealed class Endpoint(AppDbContext db)
    : Endpoint<Request, List<ListResponse>>
{
    public override void Configure()
    {
        Get("/visits/{VisitId}/dental/referrals");
        Roles(StaffRoles.DentalRead);
        Summary(s =>
            s.Summary =
                "List the dental referrals of a visit's dental consultation, newest first"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var dental = await db
            .DentalConsults.AsNoTracking()
            .FirstOrNotFoundAsync(
                x => x.VisitId == req.VisitId,
                "Dental consultation was not found.",
                ct
            );

        var referrals = await db
            .Referrals.AsNoTracking()
            .Where(x => x.DentalConsultId == dental.Id)
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Select(x => new ListResponse(
                x.Id,
                x.ReferredFor,
                x.ReferralNotes,
                x.ReferralState,
                x.ReferralOutcome,
                x.ConsultId,
                x.CreatedAt,
                x.ReferralSummary,
                x.ReferralRunId,
                x.ReferralRun == null ? null : x.ReferralRun.Date,
                x.ReferralRun == null ? null : x.ReferralRun.Time,
                x.Kind,
                x.VisitId,
                x.DentalConsultId,
                x.Priority,
                x.RecommendedFacility
            ))
            .ToListAsync(ct);

        await Send.OkAsync(referrals, ct);
    }
}
