using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Notifications.List.Get;

/// <summary>A page of your notifications, newest first, and how many of all of them are unread.</summary>
public sealed record Response(List<NotificationItem> Items, int UnreadCount, bool HasMore);

/// <summary>One notification in your inbox. ReadAt is null while unread.</summary>
public sealed record NotificationItem(
    Guid Id,
    StaffNotificationKind Kind,
    string Title,
    string? Body,
    string? Url,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReadAt
);
