using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.Create.Post;

/// <summary>
/// Referral just opened, including the patient. A medical referral also carries the consult's doctor;
/// a dental one has no consult or doctor (<c>ConsultId</c>, <c>DoctorId</c>, <c>DoctorNickname</c> are null).
/// </summary>
public sealed record Response(
    Guid Id,
    string ReferredFor,
    string? ReferralNotes,
    ReferralState ReferralState,
    string? ReferralOutcome,
    Guid? ConsultId,
    DateTimeOffset CreatedAt,
    DateTimeOffset ConsultDate,
    Guid? DoctorId,
    Guid PatientId,
    string PatientName,
    string? DoctorNickname,
    string? ReferralSummary,
    Guid? ReferralRunId,
    DateOnly? RunDate,
    TimeOnly? RunTime,
    ReferralKind Kind,
    Guid VisitId,
    Guid? DentalConsultId,
    ReferralPriority? Priority,
    string? RecommendedFacility
);
