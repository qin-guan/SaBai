namespace SaBai.API.Endpoints.Broadcasts.Attachments.Add.Post;

/// <summary>
/// Multipart upload of files (PDF, JPEG, PNG or DOCX, 25 MB each) to send with a broadcast. Only
/// its sender can add them, only before it is published, and a broadcast carries at most 5.
/// </summary>
public sealed record Request
{
    public Guid Id { get; init; }

    public List<IFormFile>? Files { get; init; }
}
