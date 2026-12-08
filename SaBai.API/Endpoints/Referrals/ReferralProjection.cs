using System.Linq.Expressions;
using SaBai.API.Auth;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals;

/// <summary>
/// Shared pieces of the referral endpoints. Patient, village and visit always come from
/// <see cref="Referral.Visit"/> (a dental referral has no consult), and the doctor only exists for
/// a medical referral.
/// </summary>
internal static class ReferralProjection
{
    /// <summary>The full referral read (<c>GET /referrals/{id}</c> and every update that returns the referral).</summary>
    public static readonly Expression<Func<Referral, Get.Response>> ToGet = x => new Get.Response(
        x.Id,
        x.ReferredFor,
        x.ReferralNotes,
        x.ReferralState,
        x.ReferralOutcome,
        x.ConsultId,
        x.CreatedAt,
        x.UpdatedAt,
        x.Consult != null ? x.Consult.Date : x.DentalConsult!.RecordedAt ?? x.Visit.Date,
        x.Consult != null ? x.Consult.DoctorId : null,
        x.Visit.PatientId,
        x.Visit.Patient.Name,
        x.Visit.Patient.DateOfBirth,
        x.Visit.Patient.Gender,
        x.Visit.Patient.ContactNo,
        x.Visit.Patient.HasPoorCard,
        x.Visit.Patient.HasBS2Card,
        x.Visit.Patient.HasSabaiCard,
        x.Visit.Patient.PhotoStoredFileName != null,
        x.Visit.VillageCodeId,
        x.Visit.VillageCode.Code,
        x.Visit.VillageCode.ColorHex,
        x.Consult != null ? x.Consult.Doctor.Nickname : null,
        x.ReferredToId,
        x.MemberInChargeId,
        x.GuardiansContacted,
        x.ClassOfService,
        x.DescriptionOfService,
        x.PatientSummaryFromScreening,
        x.RemarksAtBooth,
        x.MemberOnRunId,
        x.PresentAtReferralParty,
        x.ReferralPartyResults,
        x.FollowUp,
        x.DoctorsUpdated,
        x.AmountPaidUsd,
        x.AmountPaidRiels,
        x.MemberWhoPaidId,
        x.ReferralSummary,
        x.ReferralRunId,
        x.ReferralRun == null ? null : x.ReferralRun.Date,
        x.ReferralRun == null ? null : x.ReferralRun.Time,
        x.Kind,
        x.VisitId,
        x.DentalConsultId,
        x.Priority,
        x.RecommendedFacility
    );

    /// <summary>
    /// Whether the signed-in staff may read (<paramref name="write"/> false) or change a referral of this
    /// kind. Medical referrals belong to the referral pages (<see cref="StaffRoles.ReferralWork"/>).
    /// A dental referral is created and edited by dental staff (<see cref="StaffRoles.DentalWork"/>) only,
    /// and read by dental staff and by the referral pages, which list it.
    /// </summary>
    public static bool MayAccess(System.Security.Claims.ClaimsPrincipal user, ReferralKind kind, bool write)
    {
        var referralWork = StaffRoles.ReferralWork.Any(user.IsInRole);
        var dentalWork = StaffRoles.DentalWork.Any(user.IsInRole);
        return kind == ReferralKind.Medical
            ? referralWork
            : write ? dentalWork : dentalWork || referralWork;
    }
}
