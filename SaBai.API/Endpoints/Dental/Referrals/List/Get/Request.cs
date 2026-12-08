namespace SaBai.API.Endpoints.Dental.Referrals.List.Get;

/// <summary>Identifies the visit whose dental referrals are requested.</summary>
public sealed record Request
{
    public Guid VisitId { get; init; }
}
