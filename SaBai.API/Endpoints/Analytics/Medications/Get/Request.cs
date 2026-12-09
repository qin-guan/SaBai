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

    /// <summary>
    /// Count only orders for patients under 18 (<c>under18</c>) or aged 18 and over (<c>adult</c>), by
    /// their age when the order was placed. Stock figures are not affected. Defaults to everyone.
    /// </summary>
    public AgeGroup? Age { get; init; }
}
