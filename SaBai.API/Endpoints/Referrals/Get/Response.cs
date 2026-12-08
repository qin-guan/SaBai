using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.Get;

/// <summary>
/// Referral with consult, doctor nickname, patient, and the village of the visit it was made at.
/// Patient, village and visit always come from the referral's visit. A dental referral has no
/// consult and no doctor: <c>ConsultId</c>, <c>DoctorId</c> and <c>DoctorNickname</c> are null and
/// <c>ConsultDate</c> is when the dental consult was recorded.
/// </summary>
public sealed record Response(
    Guid Id,
    string ReferredFor,
    string? ReferralNotes,
    ReferralState ReferralState,
    string? ReferralOutcome,
    Guid? ConsultId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset ConsultDate,
    Guid? DoctorId,
    Guid PatientId,
    string PatientName,
    DateTimeOffset PatientDateOfBirth,
    Gender PatientGender,
    string? PatientContactNo,
    bool PatientHasPoorCard,
    bool PatientHasBS2Card,
    bool PatientHasSabaiCard,
    bool HasPhoto,
    Guid VillageCodeId,
    string VillageCode,
    string VillageColorHex,
    string? DoctorNickname,
    // Referral booth section
    Guid? ReferredToId,
    Guid? MemberInChargeId,
    GuardiansContacted? GuardiansContacted,
    ReferralServiceClass? ClassOfService,
    string? DescriptionOfService,
    string? PatientSummaryFromScreening,
    string? RemarksAtBooth,
    // Referral party section
    Guid? MemberOnRunId,
    bool PresentAtReferralParty,
    string? ReferralPartyResults,
    bool FollowUp,
    bool DoctorsUpdated,
    // Money section
    decimal? AmountPaidUsd,
    int? AmountPaidRiels,
    Guid? MemberWhoPaidId,
    // Added later
    string? ReferralSummary,
    // Bus run the patient goes out on; all null while unscheduled
    Guid? ReferralRunId,
    DateOnly? RunDate,
    TimeOnly? RunTime,
    // Dental referrals share this table
    ReferralKind Kind,
    Guid VisitId,
    Guid? DentalConsultId,
    ReferralPriority? Priority,
    string? RecommendedFacility
);
