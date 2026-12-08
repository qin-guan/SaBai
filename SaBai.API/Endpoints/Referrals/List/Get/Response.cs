using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.List.Get;

/// <summary>
/// Referral with the consult date, doctor, patient, and the village of the visit it was made at.
/// Medical and dental referrals are listed together; a dental one has no consult or doctor
/// (<c>ConsultId</c> and <c>DoctorId</c> are null).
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
    bool HasPhoto,
    Guid VillageCodeId,
    string VillageCode,
    string VillageColorHex,
    IReadOnlyList<string> Tags,
    Guid? ReferredToId,
    decimal? AmountPaidUsd,
    int? AmountPaidRiels,
    Guid? MemberWhoPaidId,
    Guid? MemberOnRunId,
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
