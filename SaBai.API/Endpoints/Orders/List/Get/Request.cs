namespace SaBai.API.Endpoints.Orders.List.Get;

/// <summary>Optional filters for the order list.</summary>
public sealed record Request
{
    /// <summary>Order status filter. Accepts PENDING, DISPENSED, or CANCELLED.</summary>
    public string? Status { get; init; }

    /// <summary>Only orders placed from consults of this visit.</summary>
    public Guid? VisitId { get; init; }
}
