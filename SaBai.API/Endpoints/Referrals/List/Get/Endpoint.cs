using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Referrals.List.Get;

public sealed class Endpoint(AppDbContext db) : EndpointWithoutRequest<List<Response>>
{
    public override void Configure()
    {
        Get("/referrals");
        Roles(StaffRoles.ReferralWork);
        Summary(s => s.Summary = "List referrals, newest first");
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var rows = await db
            .Referrals.AsNoTracking()
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Select(x => new
            {
                x.Id,
                x.ReferredFor,
                x.ReferralNotes,
                x.ReferralState,
                x.ReferralOutcome,
                x.ConsultId,
                x.CreatedAt,
                ConsultDate = x.Consult != null
                    ? x.Consult.Date
                    : x.DentalConsult!.RecordedAt ?? x.Visit.Date,
                DoctorId = x.Consult != null ? (Guid?)x.Consult.DoctorId : null,
                x.Visit.PatientId,
                PatientName = x.Visit.Patient.Name,
                HasPhoto = x.Visit.Patient.PhotoStoredFileName != null,
                x.Visit.VillageCodeId,
                VillageCode = x.Visit.VillageCode.Code,
                VillageColorHex = x.Visit.VillageCode.ColorHex,
                x.Kind,
                x.VisitId,
                x.DentalConsultId,
                x.Priority,
                x.RecommendedFacility,
                x.ReferredToId,
                x.AmountPaidUsd,
                x.AmountPaidRiels,
                x.MemberWhoPaidId,
                x.MemberOnRunId,
                x.ReferralSummary,
                x.ReferralRunId,
                RunDate = x.ReferralRun == null ? (DateOnly?)null : x.ReferralRun.Date,
                RunTime = x.ReferralRun == null ? (TimeOnly?)null : x.ReferralRun.Time,
            })
            .ToListAsync(ct);

        var patientIds = rows.Select(x => x.PatientId).Distinct().ToArray();
        var tagsByPatient = await TagSync.LoadPatientTagsBulkAsync(db, patientIds, ct);

        var referrals = rows
            .Select(x => new Response(
                x.Id,
                x.ReferredFor,
                x.ReferralNotes,
                x.ReferralState,
                x.ReferralOutcome,
                x.ConsultId,
                x.CreatedAt,
                x.ConsultDate,
                x.DoctorId,
                x.PatientId,
                x.PatientName,
                x.HasPhoto,
                x.VillageCodeId,
                x.VillageCode,
                x.VillageColorHex,
                tagsByPatient[x.PatientId].ToList(),
                x.ReferredToId,
                x.AmountPaidUsd,
                x.AmountPaidRiels,
                x.MemberWhoPaidId,
                x.MemberOnRunId,
                x.ReferralSummary,
                x.ReferralRunId,
                x.RunDate,
                x.RunTime,
                x.Kind,
                x.VisitId,
                x.DentalConsultId,
                x.Priority,
                x.RecommendedFacility
            ))
            .ToList();

        await Send.OkAsync(referrals, ct);
    }
}
