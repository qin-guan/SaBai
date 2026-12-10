namespace SaBai.API.Endpoints.Broadcasts.Attachments;

/// <summary>A file or image sent with a broadcast.</summary>
/// <param name="Id">Fetch its bytes from <c>GET /broadcasts/{broadcastId}/attachments/{id}/content</c>.</param>
/// <param name="ContentType">The type found in the file on upload: PDF, JPEG, PNG or DOCX.</param>
public sealed record AttachmentResponse(Guid Id, string FileName, string ContentType, long SizeBytes);
