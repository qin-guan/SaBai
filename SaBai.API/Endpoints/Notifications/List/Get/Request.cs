namespace SaBai.API.Endpoints.Notifications.List.Get;

/// <summary>
/// Inbox paging. Limit defaults to 50 (max 200). Before returns only notifications older than
/// that id, to load the next page of a long history.
/// </summary>
public sealed record Request
{
    public const int DefaultLimit = 50;

    public const int MaxLimit = 200;

    public int? Limit { get; init; }

    public Guid? Before { get; init; }
}
