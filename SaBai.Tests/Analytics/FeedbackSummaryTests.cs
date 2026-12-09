using SaBai.API.Endpoints.Feedback.List.Get;

namespace SaBai.Tests.Analytics;

public class FeedbackSummaryTests
{
    [Test]
    public async Task Summarises_Each_Action_With_The_Lowest_Average_First()
    {
        var actions = FeedbackSummary.Summarise([
            ("vitals.save", 5, false),
            ("vitals.save", 4, true),
            ("order.dispense", 2, true),
            ("order.dispense", 1, false),
            ("order.dispense", 2, false),
        ]);

        await Assert.That(actions.Select(x => x.Action)).IsEquivalentTo(["order.dispense", "vitals.save"]);
        await Assert.That(actions[0].Action).IsEqualTo("order.dispense");
        await Assert.That(actions[0].Count).IsEqualTo(3);
        await Assert.That(actions[0].Average).IsEqualTo(1.7m);
        await Assert.That(actions[0].ByRating).IsEquivalentTo([1, 2, 0, 0, 0]);
        await Assert.That(actions[0].Comments).IsEqualTo(1);
        await Assert.That(actions[1].Average).IsEqualTo(4.5m);
    }

    [Test]
    public async Task Is_Empty_With_No_Ratings()
    {
        await Assert.That(FeedbackSummary.Summarise([])).IsEmpty();
    }
}
