namespace SaBai.API.Endpoints.Analytics.Medications.Get;

/// <summary>Date range for the per-ingredient analytics. All fields are optional.</summary>
public sealed record Request
{
    /// <summary>First day to include. Defaults to 13 days before <c>to</c>.</summary>
    public DateOnly? From { get; init; }

    /// <summary>Last day to include (inclusive). Defaults to today.</summary>
    public DateOnly? To { get; init; }

    /// <summary>
    /// Minutes east of UTC that define where a day starts and ends (Cambodia is 420). Defaults to 0 (UTC).
    /// </summary>
    public int? UtcOffsetMinutes { get; init; }
}
