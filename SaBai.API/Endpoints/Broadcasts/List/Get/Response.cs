using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Broadcasts.List.Get;

/// <summary>
/// Clinic broadcast, newest first. CreatedByNickname is the sender's nickname when CreatedBy is a
/// staff account here.
/// </summary>
public sealed record Response(
    Guid Id,
    string Title,
    string Body,
    BroadcastSeverity Severity,
    string? CreatedBy,
    DateTimeOffset CreatedAt,
    DateTimeOffset? PublishedAt,
    int Attempts,
    string? CreatedByNickname = null
);
