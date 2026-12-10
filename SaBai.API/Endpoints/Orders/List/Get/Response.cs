using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Orders.List.Get;

/// <summary>
/// Medication order for an active ingredient, with the brands and lots the pharmacy takes it from.
/// </summary>
public sealed record Response(
    Guid Id,
    Guid ConsultId,
    Guid VisitId,
    Guid PatientId,
    Guid MedicationActiveIngredientId,
    string ActiveIngredientName,
    string UnitOfMeasurement,
    int Quantity,
    OrderStatus Status,
    string DosageInstructions,
    string? Remarks,
    Guid? DispensedById,
    DateTimeOffset? DispensedAt,
    Guid? PreparedById,
    DateTimeOffset? PreparedAt,
    DateTimeOffset CreatedAt,
    IReadOnlyList<AllocationDetails> Allocations,
    string? PatientName = null,
    string? PatientDisplayId = null
)
{
    public static Response From(
        OrderDetails d,
        Guid visitId,
        Guid patientId,
        string? patientName = null,
        string? patientDisplayId = null
    ) =>
        new(
            d.Id,
            d.ConsultId,
            visitId,
            patientId,
            d.MedicationActiveIngredientId,
            d.ActiveIngredientName,
            d.UnitOfMeasurement,
            d.Quantity,
            d.Status,
            d.DosageInstructions,
            d.Remarks,
            d.DispensedById,
            d.DispensedAt,
            d.PreparedById,
            d.PreparedAt,
            d.CreatedAt,
            d.Allocations,
            patientName,
            patientDisplayId
        );
};
