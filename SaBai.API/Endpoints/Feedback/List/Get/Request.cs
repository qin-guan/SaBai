namespace SaBai.API.Endpoints.Feedback.List.Get;

/// <summary>Which ratings to read. All fields are optional.</summary>
public sealed record Request
{
    public const int DefaultLimit = 100;

    public const int MaxLimit = 500;

    /// <summary>Only ratings given on or after this day (UTC). Defaults to all.</summary>
    public DateOnly? From { get; init; }

    /// <summary>How many of the newest ratings to list (default 100, max 500). The summary always covers all of them.</summary>
    public int? Limit { get; init; }
}
