namespace SaBai.API.Endpoints.Referrals.Pdf.Get;

/// <summary>Identifies the referral to render as a PDF.</summary>
public sealed record Request
{
    public Guid Id { get; init; }
}
