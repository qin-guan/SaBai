using SaBai.API.Domain;
using SaBai.API.Endpoints.Analytics.Daily.Get;

namespace SaBai.API.Endpoints.Analytics.Medications.Get;

/// <summary>Turns order rows into per-ingredient usage for a range of days.</summary>
public static class MedicationUsage
{
    /// <summary>An active ingredient and what can be ordered of it now.</summary>
    public sealed record IngredientRow(
        Guid Id,
        string Name,
        string UnitOfMeasurement,
        int FallBelow,
        int AvailableNow
    );

    /// <summary>An order that was placed or dispensed in (or near) the range.</summary>
    public sealed record OrderRow(
        Guid IngredientId,
        OrderStatus Status,
        int Quantity,
        DateTimeOffset CreatedAt,
        DateTimeOffset? DispensedAt,
        Guid PatientId
    );

    /// <summary>Units of one brand handed out for an order dispensed at <paramref name="DispensedAt"/>.</summary>
    public sealed record AllocationRow(
        Guid IngredientId,
        string BrandName,
        int Quantity,
        DateTimeOffset DispensedAt
    );

    /// <summary>
    /// One entry per ingredient. Orders count as placed on the day they were created and as
    /// dispensed on the day they were handed out; rows outside <paramref name="days"/> are ignored.
    /// </summary>
    public static List<IngredientUsage> Summarise(
        DayBuckets days,
        IEnumerable<IngredientRow> ingredients,
        IEnumerable<OrderRow> orders,
        IEnumerable<AllocationRow> allocations
    )
    {
        var ordersByIngredient = orders.ToLookup(x => x.IngredientId);
        var brandsByIngredient = allocations
            .Where(x => days.IndexOf(x.DispensedAt) >= 0)
            .ToLookup(x => x.IngredientId);

        return ingredients
            .Select(ingredient =>
            {
                var byDay = new int[days.Count];
                var patients = new HashSet<Guid>();
                int placed = 0,
                    cancelled = 0,
                    dispensed = 0;
                foreach (var order in ordersByIngredient[ingredient.Id])
                {
                    if (days.IndexOf(order.CreatedAt) >= 0)
                    {
                        placed++;
                        if (order.Status == OrderStatus.Cancelled)
                        {
                            cancelled++;
                        }
                    }

                    if (
                        order.Status == OrderStatus.Dispensed
                        && order.DispensedAt is { } at
                        && days.IndexOf(at) is var day and >= 0
                    )
                    {
                        dispensed++;
                        byDay[day] += order.Quantity;
                        patients.Add(order.PatientId);
                    }
                }

                var brands = brandsByIngredient[ingredient.Id]
                    .GroupBy(x => x.BrandName)
                    .Select(g => new BrandUsage(g.Key, g.Sum(x => x.Quantity)))
                    .OrderByDescending(x => x.UnitsDispensed)
                    .ThenBy(x => x.BrandName, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                return new IngredientUsage(
                    ingredient.Id,
                    ingredient.Name,
                    ingredient.UnitOfMeasurement,
                    placed,
                    cancelled,
                    dispensed,
                    byDay.Sum(),
                    patients.Count,
                    byDay.Count(units => units > 0),
                    [.. byDay],
                    brands,
                    ingredient.AvailableNow,
                    ingredient.FallBelow,
                    ingredient.AvailableNow <= ingredient.FallBelow
                );
            })
            .OrderByDescending(x => x.OrdersDispensed)
            .ThenByDescending(x => x.UnitsDispensed)
            .ThenBy(x => x.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(x => x.IngredientId)
            .ToList();
    }
}
