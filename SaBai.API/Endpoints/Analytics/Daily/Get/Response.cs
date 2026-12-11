using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Analytics.Daily.Get;

/// <summary>Counts for one day. Every day in the range is present, with zeros when nothing happened.</summary>
/// <param name="Date">The local day, as set by <c>utcOffsetMinutes</c>.</param>
/// <param name="Registrations">New patients registered.</param>
/// <param name="PatientsSeen">
/// Patients checked in that day: distinct patients with a visit dated that day, so a patient
/// checked in twice on one day counts once.
/// </param>
/// <param name="Vitals">Vitals station records first saved.</param>
/// <param name="Eyesight">Vision station records first saved.</param>
/// <param name="Dental">Dental station records first saved.</param>
/// <param name="Consults">Doctor consults held.</param>
/// <param name="Diagnoses">Diagnoses recorded in those consults.</param>
/// <param name="ReferralsCreated">Referrals raised by doctors.</param>
/// <param name="ReferralsOut">Referred patients scheduled on a bus run that leaves on this day.</param>
/// <param name="OrdersPlaced">Pharmacy orders placed (cancelled ones included).</param>
/// <param name="OrdersDispensed">Pharmacy orders handed out.</param>
/// <param name="UnitsDispensed">Units of medication handed out across those orders.</param>
public sealed record DayStats(
    DateOnly Date,
    int Registrations,
    int PatientsSeen,
    int Vitals,
    int Eyesight,
    int Dental,
    int Consults,
    int Diagnoses,
    int ReferralsCreated,
    int ReferralsOut,
    int OrdersPlaced,
    int OrdersDispensed,
    int UnitsDispensed
);

/// <summary>Diagnoses of one category, in total and per day.</summary>
/// <param name="Category">Null for diagnoses saved without a category.</param>
/// <param name="ByDay">One count per entry of <c>days</c>, in the same order.</param>
public sealed record DiagnosisCategoryStats(DiagnosisCategory? Category, int Total, List<int> ByDay);

/// <summary>Patients seen over the range by gender, each patient once.</summary>
public sealed record GenderStats(int Male, int Female);

/// <param name="Age">The age group counted.</param>
/// <param name="Days">One entry per day from <c>from</c> to <c>to</c>, oldest first.</param>
/// <param name="Totals">
/// Sums over the range. <c>patientsSeen</c> counts each patient once however many days they came,
/// so it can be lower than the sum of the days. <c>date</c> is <c>from</c>.
/// </param>
/// <param name="DiagnosisCategories">Largest category first.</param>
/// <param name="Genders">Distinct patients seen over the range, split by gender.</param>
public sealed record Response(
    DateOnly From,
    DateOnly To,
    int UtcOffsetMinutes,
    AgeGroup Age,
    List<DayStats> Days,
    DayStats Totals,
    List<DiagnosisCategoryStats> DiagnosisCategories,
    GenderStats Genders
);
