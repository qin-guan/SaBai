using SaBai.API.Endpoints.Analytics;
using SaBai.API.Endpoints.Analytics.Daily.Get;
using SaBai.API.Endpoints.Analytics.DentalTreatments.Get;

namespace SaBai.Tests.Analytics;

public sealed class TreatmentUsageTests
{
    private static readonly DateOnly From = new(2026, 3, 1);
    private static readonly DayBuckets Days = new(From, new DateOnly(2026, 3, 3), 420);
    private static readonly DateTimeOffset Child = new(2016, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static TreatmentUsage.ConsultRow Consult(
        Guid patient,
        DateTimeOffset seenAt,
        params TreatmentUsage.Done[] done
    ) => new(patient, Child, seenAt, done);

    private static DateTimeOffset At(int day, int hour) => new(2026, 3, day, hour, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task CountsEachTreatmentPerConsultAndDistinctPatients()
    {
        // Arrange
        var patient = Guid.NewGuid();
        TreatmentUsage.ConsultRow[] consults =
        [
            Consult(patient, At(1, 2), new(DentalTreatment.Fluoride, null), new(DentalTreatment.Sdf, null)),
            // 20:00 UTC on the 1st is the 2nd in Cambodia.
            Consult(patient, At(1, 20), new TreatmentUsage.Done(DentalTreatment.Fluoride, null)),
        ];

        // Act
        var (treatments, patients) = TreatmentUsage.Summarise(Days, 420, AgeGroup.All, consults);

        // Assert
        var fluoride = treatments[(int)DentalTreatment.Fluoride];
        await Assert.That(fluoride.Given).IsEqualTo(2);
        await Assert.That(fluoride.Patients).IsEqualTo(1);
        await Assert.That(string.Join(",", fluoride.GivenByDay)).IsEqualTo("1,1,0");
        await Assert.That(treatments[(int)DentalTreatment.Sdf].Given).IsEqualTo(1);
        await Assert.That(treatments[(int)DentalTreatment.Scaling].Given).IsEqualTo(0);
        await Assert.That(treatments.Count).IsEqualTo(4);
        await Assert.That(patients).IsEqualTo(1);
    }

    [Test]
    public async Task TreatmentDate_DecidesTheDay()
    {
        // Arrange: seen on the 1st, one treatment dated the 3rd and one dated before the range.
        var consult = Consult(
            Guid.NewGuid(),
            At(1, 2),
            new(DentalTreatment.Sealant, new DateOnly(2026, 3, 3)),
            new(DentalTreatment.Scaling, new DateOnly(2026, 2, 27))
        );

        // Act
        var (treatments, _) = TreatmentUsage.Summarise(Days, 420, AgeGroup.All, [consult]);

        // Assert
        await Assert.That(string.Join(",", treatments[(int)DentalTreatment.Sealant].GivenByDay)).IsEqualTo("0,0,1");
        await Assert.That(treatments[(int)DentalTreatment.Scaling].Given).IsEqualTo(0);
    }

    [Test]
    public async Task AgeGroup_IsTheAgeOnTheDayOfTreatment()
    {
        // Arrange: turns 18 on the 2nd.
        var birth = new DateTimeOffset(2008, 3, 2, 0, 0, 0, TimeSpan.Zero);
        var consult = new TreatmentUsage.ConsultRow(
            Guid.NewGuid(),
            birth,
            At(1, 2),
            [new(DentalTreatment.Fluoride, new DateOnly(2026, 3, 2))]
        );

        // Act
        var (adult, _) = TreatmentUsage.Summarise(Days, 420, AgeGroup.Adult, [consult]);
        var (under, patients) = TreatmentUsage.Summarise(Days, 420, AgeGroup.Under18, [consult]);

        // Assert
        await Assert.That(adult[(int)DentalTreatment.Fluoride].Given).IsEqualTo(1);
        await Assert.That(under[(int)DentalTreatment.Fluoride].Given).IsEqualTo(0);
        await Assert.That(patients).IsEqualTo(0);
    }
}
