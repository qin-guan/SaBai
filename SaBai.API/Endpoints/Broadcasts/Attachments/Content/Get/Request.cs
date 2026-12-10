namespace SaBai.API.Endpoints.Broadcasts.Attachments.Content.Get;

/// <summary>Identifies the broadcast and which of its attachments to download.</summary>
public sealed record Request
{
    public Guid Id { get; init; }

    public Guid AttachmentId { get; init; }
}
