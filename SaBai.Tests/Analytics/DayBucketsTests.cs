using SaBai.API.Endpoints.Analytics.Daily.Get;

namespace SaBai.Tests.Analytics;

public sealed class DayBucketsTests
{
    private static readonly DateOnly From = new(2026, 12, 5);
    private static readonly DateOnly To = new(2026, 12, 7);

    [Test]
    public async Task Range_CoversWholeLocalDays()
    {
        var buckets = new DayBuckets(From, To, 420);

        await Assert.That(buckets.Count).IsEqualTo(3);
        // Cambodia midnight is 17:00 UTC the day before.
        await Assert
            .That(buckets.StartUtc)
            .IsEqualTo(new DateTimeOffset(2026, 12, 4, 17, 0, 0, TimeSpan.Zero));
        await Assert
            .That(buckets.EndUtc)
            .IsEqualTo(new DateTimeOffset(2026, 12, 7, 17, 0, 0, TimeSpan.Zero));
    }

    [Test]
    public async Task IndexOf_UsesTheLocalDay_NotTheUtcDay()
    {
        var buckets = new DayBuckets(From, To, 420);

        // 16:59 UTC on the 4th is 23:59 local on the 4th: before the range.
        var before = new DateTimeOffset(2026, 12, 4, 16, 59, 0, TimeSpan.Zero);
        // 17:00 UTC on the 4th is 00:00 local on the 5th: first day.
        var first = new DateTimeOffset(2026, 12, 4, 17, 0, 0, TimeSpan.Zero);
        // 16:59 UTC on the 7th is 23:59 local on the 7th: last day.
        var last = new DateTimeOffset(2026, 12, 7, 16, 59, 0, TimeSpan.Zero);
        var after = new DateTimeOffset(2026, 12, 7, 17, 0, 0, TimeSpan.Zero);

        await Assert.That(buckets.IndexOf(before)).IsEqualTo(-1);
        await Assert.That(buckets.IndexOf(first)).IsEqualTo(0);
        await Assert.That(buckets.IndexOf(last)).IsEqualTo(2);
        await Assert.That(buckets.IndexOf(after)).IsEqualTo(-1);
    }

    [Test]
    public async Task IndexOf_HandlesNegativeOffsets_AndOtherOffsetsOnTheInput()
    {
        var buckets = new DayBuckets(From, To, -300);

        // 02:00 UTC on the 6th is 21:00 on the 5th at UTC-5, whatever offset the instant carries.
        var at = new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.FromHours(7));

        await Assert.That(buckets.IndexOf(at)).IsEqualTo(0);
    }

    [Test]
    public async Task IndexOf_DateOnly_IsRangeChecked()
    {
        var buckets = new DayBuckets(From, To, 0);

        await Assert.That(buckets.IndexOf(new DateOnly(2026, 12, 4))).IsEqualTo(-1);
        await Assert.That(buckets.IndexOf(new DateOnly(2026, 12, 6))).IsEqualTo(1);
        await Assert.That(buckets.IndexOf(new DateOnly(2026, 12, 8))).IsEqualTo(-1);
    }
}
