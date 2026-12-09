using SaBai.API.Live;

namespace SaBai.Tests.Live;

public sealed class ChangeHubTests
{
    [Test]
    public async Task Publish_ReachesEverySubscriber_WithTheAreasInOrder()
    {
        var hub = new ChangeHub();
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await using var first = hub.SubscribeAsync(stop.Token).GetAsyncEnumerator(stop.Token);
        await using var second = hub.SubscribeAsync(stop.Token).GetAsyncEnumerator(stop.Token);
        // A subscription starts when it is first read.
        var firstNext = first.MoveNextAsync().AsTask();
        var secondNext = second.MoveNextAsync().AsTask();
        await WaitForSubscribersAsync([firstNext, secondNext]);

        hub.Publish(["orders", "medication"]);

        await Assert.That(await firstNext).IsTrue();
        await Assert.That(await secondNext).IsTrue();
        await Assert.That(first.Current.Areas).IsEquivalentTo(["medication", "orders"]);
        await Assert.That(first.Current.Areas[0]).IsEqualTo("medication");
        await Assert.That(second.Current.Areas.Count).IsEqualTo(2);
    }

    [Test]
    public async Task Publish_WithNoAreas_SendsNothing()
    {
        var hub = new ChangeHub();
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await using var subscriber = hub.SubscribeAsync(stop.Token).GetAsyncEnumerator(stop.Token);
        var next = subscriber.MoveNextAsync().AsTask();
        await WaitForSubscribersAsync([next]);

        hub.Publish([]);
        hub.Publish(["patients"]);

        await Assert.That(await next).IsTrue();
        await Assert.That(subscriber.Current.Areas).IsEquivalentTo(["patients"]);
    }

    /// <summary>A read registers its subscription before its first await, so it is in place once started.</summary>
    private static async Task WaitForSubscribersAsync(Task<bool>[] pending)
    {
        await Task.Yield();
        await Assert.That(pending.All(x => !x.IsFaulted)).IsTrue();
    }
}
