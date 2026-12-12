using Microsoft.AspNetCore.Identity;
using SaBai.API.Domain;

namespace SaBai.API.Live;

/// <summary>
/// The parts of the clinic's data a client may have on screen. When a row is saved, its area is
/// what open clients are told changed (see <see cref="ChangeHub"/>), so they can reload the lists
/// that show it. An area is a name only: it never says which patient or record changed.
/// </summary>
public static class DataAreas
{
    public const string VillageCodes = "village-codes";
    public const string Patients = "patients";
    public const string Visits = "visits";
    public const string Vitals = "vitals";
    public const string Eyesight = "eyesight";
    public const string Dental = "dental";
    public const string Consults = "consults";
    public const string Referrals = "referrals";
    public const string Medication = "medication";
    public const string Orders = "orders";
    public const string Files = "files";
    public const string Tags = "tags";
    public const string Staff = "staff";

    /// <summary>Staff inboxes. Says only that someone got a notification, never who.</summary>
    public const string Notifications = "notifications";

    private static readonly Dictionary<Type, string> ByEntity = new()
    {
        [typeof(VillageCode)] = VillageCodes,
        [typeof(ClinicSettings)] = VillageCodes,
        [typeof(Patient)] = Patients,
        [typeof(PatientTag)] = Patients,
        [typeof(PatientConsent)] = Patients,
        [typeof(Visit)] = Visits,
        [typeof(Domain.Vitals)] = Vitals,
        [typeof(ChildVitals)] = Vitals,
        [typeof(PubertyAssessment)] = Vitals,
        [typeof(Domain.Eyesight)] = Eyesight,
        [typeof(DentalConsult)] = Dental,
        [typeof(DentalAttachment)] = Dental,
        [typeof(Consult)] = Consults,
        [typeof(Diagnosis)] = Consults,
        [typeof(Referral)] = Referrals,
        [typeof(ReferralPartner)] = Referrals,
        [typeof(ReferralRun)] = Referrals,
        [typeof(PnLedgerEntry)] = Referrals,
        [typeof(MedicationActiveIngredient)] = Medication,
        [typeof(MedicationBrand)] = Medication,
        [typeof(MedicationStock)] = Medication,
        [typeof(StockChange)] = Medication,
        [typeof(Order)] = Orders,
        [typeof(OrderAllocation)] = Orders,
        [typeof(StoredFile)] = Files,
        [typeof(Tag)] = Tags,
        [typeof(StaffUserTag)] = Tags,
        [typeof(StaffUser)] = Staff,
        [typeof(IdentityRole<Guid>)] = Staff,
        [typeof(IdentityUserRole<Guid>)] = Staff,
        [typeof(StaffNotification)] = Notifications,
    };

    /// <summary>
    /// Entities no screen shows live: logs, keys and the server's own bookkeeping. Broadcasts have
    /// their own event. Every entity must be here or have an area (checked by a test), so a new
    /// one is not forgotten.
    /// </summary>
    private static readonly HashSet<Type> Silent =
    [
        typeof(Broadcast),
        typeof(BroadcastAttachment),
        typeof(Feedback),
        typeof(StaffPushSubscription),
        typeof(AuditLogEntry),
        typeof(AuditFieldChange),
        typeof(DisclosureLog),
        typeof(Sync.SyncOutboxEntry),
        typeof(Sync.SyncIdMap),
        typeof(Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.DataProtectionKey),
        typeof(IdentityUserClaim<Guid>),
        typeof(IdentityRoleClaim<Guid>),
        typeof(IdentityUserLogin<Guid>),
        typeof(IdentityUserToken<Guid>),
    ];

    /// <summary>Whether <paramref name="entityType"/> is deliberately not announced.</summary>
    public static bool IsSilent(Type entityType) => Silent.Contains(entityType);

    /// <summary>The area a saved row of <paramref name="entityType"/> belongs to, or null when no screen shows it live.</summary>
    public static string? Of(Type entityType) => ByEntity.GetValueOrDefault(entityType);

    /// <summary>Whether <paramref name="entityType"/> has an area.</summary>
    public static bool Covers(Type entityType) => ByEntity.ContainsKey(entityType);
}
