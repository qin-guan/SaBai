namespace SaBai.API.Endpoints.Dental.Attachments.Add.Post;

/// <param name="VisitId">The visit whose dental consultation gets the file.</param>
/// <param name="FileId">A file uploaded with <c>POST /files</c> for the visit's patient. Attaching the same file again returns the existing attachment.</param>
public sealed record Request
{
    public Guid VisitId { get; init; }

    public Guid FileId { get; init; }
}
