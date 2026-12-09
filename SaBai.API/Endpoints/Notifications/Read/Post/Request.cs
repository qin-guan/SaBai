namespace SaBai.API.Endpoints.Notifications.Read.Post;

/// <summary>
/// Marks your notifications read. With Ids, only those; otherwise every notification up to and
/// including UpTo, or all of them when UpTo is not given either. A notification that arrives
/// after the list you saw has a higher id than UpTo, so it stays unread.
/// </summary>
public sealed record Request
{
    public List<Guid>? Ids { get; init; }

    public Guid? UpTo { get; init; }
}
