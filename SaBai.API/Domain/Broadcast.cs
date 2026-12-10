namespace SaBai.API.Domain;

public sealed class Broadcast
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Title { get; set; }

    public required string Body { get; set; }

    public BroadcastSeverity Severity { get; set; } = BroadcastSeverity.Info;

    public string? CreatedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? PublishedAt { get; set; }

    public int Attempts { get; set; }

    public List<BroadcastAttachment> Attachments { get; set; } = [];
}

/// <summary>
/// A file or image sent with a broadcast (a message in the clinic chat). The bytes live in the
/// same bucket as every other upload, under <see cref="StoredFileName"/>; the row goes when the
/// broadcast is deleted.
/// </summary>
public sealed class BroadcastAttachment
{
    /// <summary>Most files one message can carry.</summary>
    public const int MaxPerBroadcast = 5;

    /// <summary>Prefix of the bucket keys, which keeps chat uploads apart from clinical files.</summary>
    public const string KeyPrefix = "chat/";

    public Guid Id { get; set; } = Guid.CreateVersion7();

    public Guid BroadcastId { get; set; }

    public Broadcast Broadcast { get; set; } = null!;

    public required string FileName { get; set; }

    public required string StoredFileName { get; set; }

    /// <summary>The type found in the file's bytes on upload, never one the client claimed.</summary>
    public required string ContentType { get; set; }

    public long SizeBytes { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
