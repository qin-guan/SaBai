using SaBai.API.Domain;
using SaBai.Import.Upstream;

namespace SaBai.Import.Importing;

/// <summary>Units of one upstream stock row that an order holds (pending) or handed out (dispensed).</summary>
public sealed record PlannedAllocation(int StockId, int Quantity);

/// <summary>
/// An upstream order that maps onto SaBai's model: an order for an active ingredient with its
/// allocations to batches. <see cref="Allocations"/> is empty for a cancelled order (it holds nothing).
/// </summary>
/// <param name="CreatedAtIsFallback">
/// Upstream's <c>orders</c> has no timestamp; <see cref="CreatedAt"/> is when its stock was reserved
/// (database source) or, when that is not known, the consult's date.
/// </param>
/// <param name="DispensedAt">When the order was approved upstream (the stock row went to <c>dispensed</c>); null when unknown.</param>
/// <param name="DispensedBy">The upstream user who did it; null when unknown.</param>
public sealed record PlannedOrder(
    int Id,
    OrderStatus Status,
    int ConsultId,
    int IngredientId,
    int Quantity,
    string DosageInstructions,
    DateTimeOffset CreatedAt,
    bool CreatedAtIsFallback,
    DateTimeOffset? DispensedAt,
    Guid? DispensedBy,
    IReadOnlyList<PlannedAllocation> Allocations
);

/// <summary>
/// What the orders of a snapshot become, worked out before anything is written because the stock
/// stage depends on it: which upstream stock rows are backed by an order that will be imported.
/// </summary>
/// <param name="ReservedStock">Upstream stock rows (status <c>reserved</c>) held by an importable pending order.</param>
/// <param name="DispensedStock">
/// Upstream stock rows (status <c>dispensed</c>) handed out by an importable approved order, with the time
/// their batch's creation log is stamped (not after the order's own times, so the log reads in order).
/// </param>
public sealed record OrderPlan(
    IReadOnlyList<PlannedOrder> Orders,
    IReadOnlyList<(string Key, string Reason)> Failures,
    IReadOnlySet<int> ReservedStock,
    IReadOnlyDictionary<int, DateTimeOffset> DispensedStock,
    int Total
)
{
    public static readonly OrderPlan Empty = new([], [], new HashSet<int>(), new Dictionary<int, DateTimeOffset>(), 0);
}

/// <summary>
/// Maps upstream orders onto SaBai's reservation model (a pure function of the snapshot; see README,
/// Pharmacy). Upstream reserves <em>whole stock rows</em> for an order (splitting the last one), so a
/// row's quantity is what it contributed: an order's allocations are its rows' quantities. Upstream
/// moves the rows to <c>reserved</c> when the order is placed, to <c>dispensed</c> when it is approved
/// and back to <c>active</c> when it is cancelled, so:
/// <list type="bullet">
/// <item>PENDING: every row must be <c>reserved</c> and the rows must add up to the order quantity.</item>
/// <item>APPROVED (becomes DISPENSED): every row must be <c>dispensed</c>, adding up to the quantity.</item>
/// <item>CANCELLED: its rows are back on the shelf (possibly reserved by another order since), so they
/// say nothing about the order except which ingredient it was for.</item>
/// </list>
/// An order that does not fit (no rows, rows of another status, rows that do not add up, a row another
/// order holds, an unknown consult) is not imported and is reported on its own with the reason.
/// The lowest order id wins a row two orders claim.
/// </summary>
public static class OrderPlanner
{
    public static OrderPlan Plan(UpstreamSnapshot up)
    {
        if (up.Orders is null)
        {
            return OrderPlan.Empty;
        }

        var stock = up.Stock.ToDictionary(x => x.Id);
        var brands = up.Brands.ToDictionary(x => x.Id);
        var consults = up.Consults.ToDictionary(x => x.Id);
        var consultsByVisit = up.Consults.ToLookup(x => x.VisitId);
        var itemsByOrder = up.OrderItems.GroupBy(x => x.OrderId).ToDictionary(g => g.Key, g => g.Select(x => x.StockId).Distinct().Order().ToList());

        // Per stock row: the latest time it went into reserved / dispensed, and who did it.
        var reservedAt = up.StockStatusChanges.Where(x => x.NewValue == "reserved")
            .GroupBy(x => x.StockId).ToDictionary(g => g.Key, g => g.Max(x => x.CreatedAt));
        var dispensedBy = up.StockStatusChanges.Where(x => x.NewValue == "dispensed")
            .GroupBy(x => x.StockId).ToDictionary(g => g.Key, g => g.OrderBy(x => x.CreatedAt).Last());

        var orders = new List<PlannedOrder>();
        var failures = new List<(string, string)>();
        var reserved = new HashSet<int>();
        var dispensed = new Dictionary<int, DateTimeOffset>();
        var claimed = new Dictionary<int, int>();

        foreach (var order in up.Orders.OrderBy(x => x.Id))
        {
            try
            {
                var planned = PlanOrder(order);
                orders.Add(planned);
                foreach (var allocation in planned.Allocations)
                {
                    claimed[allocation.StockId] = order.Id;
                    if (planned.Status == OrderStatus.Pending)
                    {
                        reserved.Add(allocation.StockId);
                    }
                    else
                    {
                        dispensed[allocation.StockId] = planned.DispensedAt is { } at && at < planned.CreatedAt ? at : planned.CreatedAt;
                    }
                }
            }
            catch (MappingException ex)
            {
                failures.Add((order.Id.ToString(), ex.Message));
            }
        }

        return new OrderPlan(orders, failures, reserved, dispensed, up.Orders.Count);

        PlannedOrder PlanOrder(UpOrder order)
        {
            var status = order.Status switch
            {
                "PENDING" => OrderStatus.Pending,
                "APPROVED" => OrderStatus.Dispensed,
                "CANCELLED" => OrderStatus.Cancelled,
                _ => throw new MappingException($"unknown order status '{order.Status}'"),
            };
            if (order.Quantity <= 0)
            {
                throw new MappingException($"quantity {order.Quantity} is not positive");
            }

            // The rows reserved for the order name its medication: brand, then active ingredient.
            var stockIds = itemsByOrder.GetValueOrDefault(order.Id) ?? [];
            if (stockIds.Count == 0)
            {
                throw new MappingException(
                    "it has no order_items, so the medication it is for is unknown (upstream marks such orders as legacy); SaBai orders need an active ingredient"
                );
            }

            var rows = stockIds.Select(id => stock.GetValueOrDefault(id)
                ?? throw new MappingException($"its stock row {id} was not returned by upstream")).ToList();
            var ingredients = rows.Select(row => (brands.GetValueOrDefault(row.MedicationBrandId)
                ?? throw new MappingException($"the brand {row.MedicationBrandId} of its stock row {row.Id} was not returned by upstream")).ActiveIngredientId)
                .Distinct().ToList();
            if (ingredients.Count != 1)
            {
                throw new MappingException($"its stock rows belong to {ingredients.Count} different active ingredients; a SaBai order is for one");
            }

            var consult = ResolveConsult(order);
            var allocations = new List<PlannedAllocation>();
            DateTimeOffset createdAt = consult.Date;
            var createdAtIsFallback = true;
            DateTimeOffset? dispensedAt = null;
            Guid? dispensedByUser = null;

            if (status != OrderStatus.Cancelled)
            {
                var expected = status == OrderStatus.Pending ? "reserved" : "dispensed";
                foreach (var row in rows)
                {
                    if (row.StockStatus != expected)
                    {
                        throw new MappingException(
                            $"its stock row {row.Id} is '{row.StockStatus}', but the rows of a {order.Status} order are '{expected}' (the order and its stock disagree)"
                        );
                    }

                    if (row.Quantity <= 0)
                    {
                        throw new MappingException($"its stock row {row.Id} has quantity {row.Quantity}");
                    }

                    if (claimed.TryGetValue(row.Id, out var other))
                    {
                        throw new MappingException($"its stock row {row.Id} is already held by order {other} (the lower order id keeps it)");
                    }

                    allocations.Add(new PlannedAllocation(row.Id, row.Quantity));
                }

                var total = allocations.Sum(x => (long)x.Quantity);
                if (total != order.Quantity)
                {
                    throw new MappingException(
                        $"its stock rows add up to {total} but the order is for {order.Quantity}; SaBai needs the allocations to add up to the order's quantity"
                    );
                }

                // Upstream stamps no time on an order, but the trigger of migration 0021 logged when its rows were reserved.
                var times = rows.Where(row => reservedAt.ContainsKey(row.Id)).Select(row => reservedAt[row.Id]).ToList();
                if (times.Count > 0)
                {
                    createdAt = times.Min();
                    createdAtIsFallback = false;
                }

                if (status == OrderStatus.Dispensed)
                {
                    var changes = rows.Where(row => dispensedBy.ContainsKey(row.Id)).Select(row => dispensedBy[row.Id]).ToList();
                    if (changes.Count > 0)
                    {
                        var last = changes.OrderBy(x => x.CreatedAt).Last();
                        dispensedAt = last.CreatedAt;
                        dispensedByUser = last.UserId;
                    }
                }
            }

            return new PlannedOrder(
                order.Id,
                status,
                consult.Id,
                ingredients[0],
                order.Quantity,
                order.DosageInstructions,
                createdAt,
                createdAtIsFallback,
                dispensedAt,
                dispensedByUser,
                allocations
            );
        }

        UpConsult ResolveConsult(UpOrder order)
        {
            if (order.ConsultId is { } consultId)
            {
                return consults.GetValueOrDefault(consultId) ?? throw new MappingException($"its consult {consultId} was not returned by upstream");
            }

            // The tRPC source: listPending groups orders by visit and says nothing about the consult.
            var visitId = order.VisitId ?? throw new MappingException("upstream gave neither its consult nor its visit");
            var candidates = consultsByVisit[visitId].ToList();
            return candidates.Count switch
            {
                1 => candidates[0],
                0 => throw new MappingException($"its visit {visitId} has no consult (upstream's pending-orders query names the visit, not the consult)"),
                _ => throw new MappingException(
                    $"its visit {visitId} has {candidates.Count} consults and upstream's pending-orders query does not say which one the order belongs to; "
                        + "use --upstream-db, which reads orders.consult_id"
                ),
            };
        }
    }
}
