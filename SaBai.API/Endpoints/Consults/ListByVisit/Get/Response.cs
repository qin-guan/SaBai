using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Consults.ListByVisit.Get;

/// <summary>Consult recorded during a visit, including its diagnoses.</summary>
public sealed record Response(
    Guid Id,
    Guid VisitId,
    DateTimeOffset Date,
    string? PastMedicalHistory,
    string? Consultation,
    string? TreatmentPlan,
    string? ReferredFor,
    string? ReferralSummary,
    string? ReferralNotes,
    string? Remarks,
    Guid DoctorId,
    string DoctorNickname,
    IReadOnlyList<DiagnosisItem> Diagnoses,
    bool IsEditLocked
)
{
    public static Response From(Consult consult) =>
        new(
            consult.Id,
            consult.VisitId,
            consult.Date,
            consult.PastMedicalHistory,
            consult.Consultation,
            consult.TreatmentPlan,
            consult.ReferredFor,
            consult.ReferralSummary,
            consult.ReferralNotes,
            consult.Remarks,
            consult.DoctorId,
            consult.Doctor.Nickname,
            [
                .. consult
                    .Diagnoses.OrderBy(x => x.Id)
                    .Select(x => new DiagnosisItem(x.Id, x.ConsultId, x.Details, x.Category)),
            ],
            consult.IsEditLocked(DateTimeOffset.UtcNow)
        );
}

/// <summary>Diagnosis recorded on a consult.</summary>
public sealed record DiagnosisItem(
    Guid Id,
    Guid ConsultId,
    string Details,
    DiagnosisCategory? Category
);
