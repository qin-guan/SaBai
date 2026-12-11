using VitalsRecord = SaBai.API.Domain.Vitals;

namespace SaBai.Tests.Vitals;

/// <summary>
/// <see cref="VitalsRecord.HasMeasurement"/> decides whether vitals were taken, for the station queue and the
/// daily analytics alike.
/// </summary>
public sealed class VitalsMeasurementTests
{
    private static readonly Func<VitalsRecord, bool> HasMeasurement = VitalsRecord.HasMeasurement.Compile();

    [Test]
    public async Task EmptyRecord_IsNotVitalsTaken()
    {
        // The record registration opens for a child's child-health and puberty answers.
        var record = new VitalsRecord
        {
            ChildVitals = new() { Pallor = true, Scoliosis = "Mild" },
            Puberty = new() { Menarche = true, MenarcheAge = 12 },
        };

        await Assert.That(HasMeasurement(record)).IsFalse();
    }

    public static IEnumerable<Func<VitalsRecord>> Measured() =>
    [
        () => new() { Height = 130m },
        () => new() { Weight = 28m },
        () => new() { Temperature = 36.6m },
        () => new() { Systolic = 120 },
        () => new() { Diastolic = 80 },
        () => new() { HeartRate = 72 },
        () => new() { HemocueCount = 12.5m },
        () => new() { DiabetesMellitus = false },
        () => new() { UrineTest = "negative" },
        () => new() { BloodGlucoseNonFasting = 5.5m },
        () => new() { BloodGlucoseFasting = 4.8m },
        () => new() { Hba1c = 5.4m },
        () => new() { Others = "none" },
    ];

    [Test]
    [MethodDataSource(nameof(Measured))]
    public async Task AnyMeasurement_IsVitalsTaken(VitalsRecord record)
    {
        await Assert.That(HasMeasurement(record)).IsTrue();
    }
}
