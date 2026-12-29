namespace SaBai.API.Endpoints.Analytics.DentalTreatments.Get;

/// <summary>The treatments a dental consultation can record as done.</summary>
public enum DentalTreatment
{
    Fluoride,
    Sealant,
    Sdf,
    Scaling,
}

/// <summary>How often one treatment was given in the range.</summary>
/// <param name="Given">
/// Dental consultations (at most one per visit) that recorded it as done, however many teeth were treated.
/// </param>
/// <param name="Patients">Distinct patients who received it.</param>
/// <param name="GivenByDay">The count for each day from <c>from</c> to <c>to</c>, oldest first.</param>
public sealed record TreatmentStats(
    DentalTreatment Treatment,
    int Given,
    int Patients,
    List<int> GivenByDay
);

/// <param name="Treatments">Every treatment, in the dental form's order, including those never given.</param>
/// <param name="PatientsTreated">Distinct patients who received at least one of them.</param>
public sealed record Response(
    DateOnly From,
    DateOnly To,
    int UtcOffsetMinutes,
    AgeGroup Age,
    List<TreatmentStats> Treatments,
    int PatientsTreated
);
