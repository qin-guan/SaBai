namespace SaBai.API.Endpoints.Dental.Attachments.Remove.Delete;

public sealed record Request
{
    public Guid VisitId { get; init; }

    public Guid FileId { get; init; }
}
