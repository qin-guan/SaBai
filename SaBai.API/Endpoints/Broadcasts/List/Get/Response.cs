using SaBai.API.Domain;
using SaBai.API.Endpoints.Broadcasts.Attachments;

namespace SaBai.API.Endpoints.Broadcasts.List.Get;

/// <summary>
/// Clinic broadcast, newest first. CreatedByNickname is the sender's nickname when CreatedBy is a
/// staff account here. Attachments are the files and images sent with it, in the order they were
/// added.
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
    string? CreatedByNickname,
    List<AttachmentResponse> Attachments
);
