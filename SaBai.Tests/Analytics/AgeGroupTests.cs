using SaBai.API.Endpoints.Analytics;

namespace SaBai.Tests.Analytics;

public class AgeGroupTests
{
    private static readonly DateTimeOffset Born = new(2008, 12, 9, 0, 0, 0, TimeSpan.Zero);

    [Test]
    public async Task Everyone_Is_In_All()
    {
        await Assert.That(AgeGroup.All.Includes(Born, Born.AddYears(5))).IsTrue();
        await Assert.That(AgeGroup.All.Includes(Born, Born.AddYears(50))).IsTrue();
    }

    [Test]
    public async Task The_Day_Before_The_18th_Birthday_Is_Under_18()
    {
        var at = Born.AddYears(18).AddDays(-1);
        await Assert.That(AgeGroup.Under18.Includes(Born, at)).IsTrue();
        await Assert.That(AgeGroup.Adult.Includes(Born, at)).IsFalse();
    }

    [Test]
    public async Task The_18th_Birthday_Is_Adult()
    {
        var at = Born.AddYears(18);
        await Assert.That(AgeGroup.Adult.Includes(Born, at)).IsTrue();
        await Assert.That(AgeGroup.Under18.Includes(Born, at)).IsFalse();
    }
}
