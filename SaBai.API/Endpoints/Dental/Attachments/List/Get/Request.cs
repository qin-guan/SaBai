namespace SaBai.API.Endpoints.Dental.Attachments.List.Get;

/// <summary>Identifies the visit whose dental attachments are requested.</summary>
public sealed record Request
{
    public Guid VisitId { get; init; }
}
