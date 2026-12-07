namespace SaBai.API.Endpoints.Analytics.Daily.Get;

/// <summary>Maps instants onto local calendar days for a fixed UTC offset.</summary>
public sealed class DayBuckets
{
    private readonly TimeSpan _offset;

    public DayBuckets(DateOnly from, DateOnly to, int utcOffsetMinutes)
    {
        From = from;
        To = to;
        _offset = TimeSpan.FromMinutes(utcOffsetMinutes);
        Count = to.DayNumber - from.DayNumber + 1;
        StartUtc = StartOfDay(from);
        EndUtc = StartOfDay(to.AddDays(1));
    }

    public DateOnly From { get; }

    public DateOnly To { get; }

    /// <summary>Number of days in the range.</summary>
    public int Count { get; }

    /// <summary>Start of the first day, as an instant (inclusive).</summary>
    public DateTimeOffset StartUtc { get; }

    /// <summary>End of the last day, as an instant (exclusive).</summary>
    public DateTimeOffset EndUtc { get; }

    public DateOnly DateAt(int index) => From.AddDays(index);

    /// <summary>The index of the local day that contains <paramref name="at"/>, or -1 when outside the range.</summary>
    public int IndexOf(DateTimeOffset at) =>
        IndexOf(DateOnly.FromDateTime((at.UtcDateTime + _offset).Date));

    /// <summary>The index of <paramref name="day"/>, or -1 when outside the range.</summary>
    public int IndexOf(DateOnly day)
    {
        var index = day.DayNumber - From.DayNumber;
        return index >= 0 && index < Count ? index : -1;
    }

    private DateTimeOffset StartOfDay(DateOnly day) =>
        new(DateTime.SpecifyKind(day.ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc) - _offset, TimeSpan.Zero);
}
