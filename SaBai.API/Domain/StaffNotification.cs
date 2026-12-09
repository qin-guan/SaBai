namespace SaBai.API.Domain;

/// <summary>
/// One notification in a staff user's inbox: something they were told about (a new order for
/// pharmacists, a new referral for PNs), kept so it can be read later even after the push
/// notification was dismissed or never arrived. One row per recipient, so each has its own read state.
/// </summary>
/// <remarks>Never holds patient details: it is shown in the same places a lock-screen push is.</remarks>
public sealed class StaffNotification
{
    public const int MaxTitleLength = 255;
    public const int MaxBodyLength = 1000;
    public const int MaxUrlLength = 512;

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid StaffUserId { get; set; }

    public StaffUser? StaffUser { get; set; }

    public StaffNotificationKind Kind { get; set; }

    public required string Title { get; set; }

    public string? Body { get; set; }

    /// <summary>Path in the web app to open, e.g. <c>/orders</c>.</summary>
    public string? Url { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>When the recipient saw it; null while unread.</summary>
    public DateTimeOffset? ReadAt { get; set; }
}
