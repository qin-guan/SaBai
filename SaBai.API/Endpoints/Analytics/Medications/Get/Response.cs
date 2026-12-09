namespace SaBai.API.Endpoints.Analytics.Medications.Get;

/// <summary>Units of one brand handed out in the range.</summary>
public sealed record BrandUsage(string BrandName, int UnitsDispensed);

/// <summary>How one active ingredient was ordered and dispensed in the range, and what is left now.</summary>
/// <param name="UnitOfMeasurement">What the quantities are counted in (tablet, bottle...).</param>
/// <param name="OrdersPlaced">Orders placed in the range, whatever became of them.</param>
/// <param name="OrdersCancelled">Of the orders placed in the range, those since cancelled.</param>
/// <param name="OrdersDispensed">Orders handed out in the range (whenever they were placed).</param>
/// <param name="UnitsDispensed">Units handed out across those orders.</param>
/// <param name="PatientsDispensedTo">Distinct patients those orders were handed to.</param>
/// <param name="DaysDispensed">Days of the range on which at least one order was handed out.</param>
/// <param name="UnitsDispensedByDay">Units handed out on each day from <c>from</c> to <c>to</c>, oldest first.</param>
/// <param name="Brands">The brands those units came from, most units first.</param>
/// <param name="AvailableNow">
/// Units that can be ordered right now: in active, unexpired batches and not reserved. Not tied to the range.
/// </param>
/// <param name="FallBelow">The ingredient's low-stock level.</param>
/// <param name="IsLowStock">Whether <c>availableNow</c> is at or below <c>fallBelow</c>.</param>
public sealed record IngredientUsage(
    Guid IngredientId,
    string Name,
    string UnitOfMeasurement,
    int OrdersPlaced,
    int OrdersCancelled,
    int OrdersDispensed,
    int UnitsDispensed,
    int PatientsDispensedTo,
    int DaysDispensed,
    List<int> UnitsDispensedByDay,
    List<BrandUsage> Brands,
    int AvailableNow,
    int FallBelow,
    bool IsLowStock
);

/// <param name="Ingredients">
/// Every active ingredient, the one with the most orders dispensed first (then most units, then by
/// name). Ingredients nobody ordered are included, with zeros.
/// </param>
public sealed record Response(
    DateOnly From,
    DateOnly To,
    int UtcOffsetMinutes,
    AgeGroup Age,
    List<IngredientUsage> Ingredients
);
