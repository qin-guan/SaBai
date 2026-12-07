using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Dental.Attachments;

/// <summary>A file attached to a visit's dental consultation.</summary>
/// <param name="FileId">The file's id; fetch its bytes from <c>GET /files/{id}/content</c>.</param>
/// <param name="AttachedAt">When the file was attached to the consultation.</param>
public sealed record AttachmentResponse(
    Guid Id,
    Guid DentalConsultId,
    Guid FileId,
    string FileName,
    string ContentType,
    long SizeBytes,
    string Description,
    DateTimeOffset AttachedAt
)
{
    public static AttachmentResponse From(DentalAttachment attachment) =>
        new(
            attachment.Id,
            attachment.DentalConsultId,
            attachment.FileId,
            attachment.File.FileName,
            SaBai.API.Storage.FileSignatures.ContentTypeOfStored(attachment.File.StoredFileName),
            attachment.File.SizeBytes,
            attachment.File.Description,
            attachment.CreatedAt
        );
}
