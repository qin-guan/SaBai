using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Push;
using SaBai.API.Telemetry;

namespace SaBai.API.Endpoints.Referrals.Create.Post;

public sealed class Endpoint(AppDbContext db, PushNotifier notifier) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Post("/referrals");
        // Medical referrals need the referral roles, dental ones the dental roles (checked below).
        Roles([.. StaffRoles.ReferralWork, .. StaffRoles.DentalWork]);
        Summary(s =>
            s.Summary = "Open a referral for a consult (medical) or for a dental consult (dental)"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var kind = req.DentalConsultId is null ? ReferralKind.Medical : ReferralKind.Dental;
        if (!ReferralProjection.MayAccess(User, kind, write: true))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }

        // The visit comes from the parent consult; patient, village and date are read through it.
        Guid visitId;
        Consult? consult = null;
        if (kind == ReferralKind.Medical)
        {
            consult = await db.Consults.FirstOrNotFoundAsync(
                x => x.Id == req.ConsultId,
                "Consult was not found.",
                ct
            );
            visitId = consult.VisitId;
        }
        else
        {
            visitId = (
                await db
                    .DentalConsults.AsNoTracking()
                    .FirstOrNotFoundAsync(
                        x => x.Id == req.DentalConsultId,
                        "Dental consultation was not found.",
                        ct
                    )
            ).VisitId;
        }

        var referral = await db.Referrals.FindExistingAsync(
            req.Id,
            x => x.ConsultId == req.ConsultId && x.DentalConsultId == req.DentalConsultId,
            ct
        );
        if (referral is null)
        {
            if (req.ReferralRunId is Guid runId)
            {
                await ReferralRunRules.EnsureAcceptingAsync(db, runId, ct);
            }

            referral = new Referral
            {
                Id = req.Id ?? Guid.CreateVersion7(),
                Kind = kind,
                ReferredFor = req.ReferredFor.Trim(),
                ReferralSummary = string.IsNullOrWhiteSpace(req.ReferralSummary)
                    ? null
                    : req.ReferralSummary.Trim(),
                ReferralNotes = req.ReferralNotes,
                Priority = req.Priority,
                RecommendedFacility = string.IsNullOrWhiteSpace(req.RecommendedFacility)
                    ? null
                    : req.RecommendedFacility.Trim(),
                ReferralRunId = req.ReferralRunId,
                ReferralState = ReferralState.New,
                ReferralOutcome = null,
                VisitId = visitId,
                ConsultId = req.ConsultId,
                DentalConsultId = req.DentalConsultId,
                CreatedAt = DateTimeOffset.UtcNow,
            };
            db.Referrals.Add(referral);
            // A referral started later from a consult saved as not referred is recorded on the consult
            // too, as if it had been chosen in the form: the consult's PDF, the patient's chart and
            // the amend form read the consult's own referral fields. A consult that already names a
            // referral keeps it.
            if (consult is not null && !Consult.IsReferred(consult.ReferredFor))
            {
                consult.ReferredFor = referral.ReferredFor;
                consult.ReferralSummary = referral.ReferralSummary;
                consult.ReferralNotes = referral.ReferralNotes;
            }
            await db.SaveChangesAsync(ct);
            SaBaiMetrics.ReferralCreated(kind == ReferralKind.Medical ? "medical" : "dental");
            // No patient details: they would show on a lock screen.
            await notifier.NotifyRoleAsync(
                StaffRoles.Pn,
                StaffNotificationKind.Referral,
                new PushNotification(
                    "New referral",
                    $"Referred for: {referral.ReferredFor}",
                    Url: $"/referrals/{referral.Id}",
                    Tag: $"referral-{referral.Id}"
                ),
                ct
            );
        }

        var created = await db
            .Referrals.AsNoTracking()
            .Where(x => x.Id == referral.Id)
            .Select(x => new Response(
                x.Id,
                x.ReferredFor,
                x.ReferralNotes,
                x.ReferralState,
                x.ReferralOutcome,
                x.ConsultId,
                x.CreatedAt,
                x.Consult != null ? x.Consult.Date : x.DentalConsult!.RecordedAt ?? x.Visit.Date,
                x.Consult != null ? x.Consult.DoctorId : null,
                x.Visit.PatientId,
                x.Visit.Patient.Name,
                x.Consult != null ? x.Consult.Doctor.Nickname : null,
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
            .FirstAsync(ct);

        await Send.CreatedAtAsync<Get.Endpoint>(new { referral.Id }, created, cancellation: ct);
    }
}
