using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Endpoints.Analytics.Daily.Get;
using DailyEndpoint = SaBai.API.Endpoints.Analytics.Daily.Get.Endpoint;

namespace SaBai.API.Endpoints.Analytics.Medications.Get;

public sealed class Endpoint(AppDbContext db, TimeProvider clock) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/analytics/medications");
        Roles(StaffRoles.AnalyticsRead);
        Summary(s =>
        {
            s.Summary = "Orders and units dispensed per active ingredient";
            s.Description =
                "For every active ingredient: orders placed, cancelled and dispensed in the range, "
                + "units handed out (in total, per day and per brand), how many patients received it, "
                + "and what can be ordered now against its low-stock level. Counts only, no patient "
                + "data. Days start and end at `utcOffsetMinutes` east of UTC. `age` narrows the orders to "
                + "patients under 18 or aged 18 and over when the order was placed.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var offset = req.UtcOffsetMinutes ?? 0;
        var to = req.To ?? DateOnly.FromDateTime(now.UtcDateTime.AddMinutes(offset));
        var from = req.From ?? to.AddDays(1 - DailyEndpoint.DefaultDays);
        if (to < from || to.DayNumber - from.DayNumber >= DailyEndpoint.MaxDays)
        {
            throw new BadRequestException($"The range must be 1 to {DailyEndpoint.MaxDays} days.");
        }

        var days = new DayBuckets(from, to, offset);
        var (start, end) = (days.StartUtc, days.EndUtc);

        var ingredients = await db
            .MedicationActiveIngredients.AsNoTracking()
            .Select(x => new MedicationUsage.IngredientRow(
                x.Id,
                x.Name,
                x.UnitOfMeasurement,
                x.FallBelow,
                // Same rule as /medication-stock/by-ingredient: what a doctor could order now.
                x.Brands.SelectMany(b => b.Stocks)
                    .Where(s => s.StockStatus == StockStatus.Active && s.Expiry >= now)
                    .Sum(s => s.Quantity - s.ReservedQuantity)
            ))
            .ToListAsync(ct);
        // The age group is the patient's on the day the order was placed, for the order and its batches alike.
        var age = req.Age ?? AgeGroup.All;
        var orders = (
            await db
                .Orders.AsNoTracking()
                .Where(x =>
                    (x.CreatedAt >= start && x.CreatedAt < end)
                    || (
                        x.Status == OrderStatus.Dispensed
                        && x.DispensedAt >= start
                        && x.DispensedAt < end
                    )
                )
                .Select(x => new
                {
                    Row = new MedicationUsage.OrderRow(
                        x.MedicationActiveIngredientId,
                        x.Status,
                        x.Quantity,
                        x.CreatedAt,
                        x.DispensedAt,
                        x.Consult.Visit.PatientId
                    ),
                    x.Consult.Visit.Patient.DateOfBirth,
                })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.Row.CreatedAt))
            .Select(x => x.Row)
            .ToList();
        var allocations = (
            await db
                .OrderAllocations.AsNoTracking()
                .Where(x =>
                    x.Order.Status == OrderStatus.Dispensed
                    && x.Order.DispensedAt >= start
                    && x.Order.DispensedAt < end
                )
                .Select(x => new
                {
                    Row = new MedicationUsage.AllocationRow(
                        x.Order.MedicationActiveIngredientId,
                        x.Stock.MedicationBrand.Name,
                        x.Quantity,
                        x.Order.DispensedAt!.Value
                    ),
                    x.Order.CreatedAt,
                    x.Order.Consult.Visit.Patient.DateOfBirth,
                })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.CreatedAt))
            .Select(x => x.Row)
            .ToList();

        await Send.OkAsync(
            new Response(
                from,
                to,
                offset,
                age,
                MedicationUsage.Summarise(days, ingredients, orders, allocations)
            ),
            ct
        );
    }
}
