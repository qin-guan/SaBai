using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using OrderResponse = SaBai.API.Endpoints.Orders.List.Get.Response;

namespace SaBai.API.Endpoints.Orders.List.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, List<Response>>
{
    public override void Configure()
    {
        Get("/orders");
        Roles(StaffRoles.OrderWork);
        Summary(s => s.Summary = "List medication orders");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var query = db.Orders.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(req.Status))
        {
            if (!TryParseStatus(req.Status, out var status))
            {
                throw new BadRequestException("status must be PENDING, DISPENSED, or CANCELLED.");
            }

            query = query.Where(x => x.Status == status);
        }

        if (req.VisitId is { } visitId)
        {
            query = query.Where(x => x.Consult.VisitId == visitId);
        }

        var orders = await query
            // Orders still waiting for the pharmacist to prepare them come first; each group newest first.
            .OrderByDescending(x => x.Status == OrderStatus.Pending && x.PreparedAt == null)
            .ThenByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Select(OrderDetails.Projection)
            .ToListAsync(ct);

        // Who each order is for, so the pharmacy board can name the patient on dispensed orders too.
        var consultIds = orders.Select(x => x.ConsultId).Distinct().ToList();
        var patients = (
            await db
                .Consults.AsNoTracking()
                .Where(x => consultIds.Contains(x.Id))
                .Select(x => new
                {
                    x.Id,
                    x.Visit.Patient.Name,
                    x.Visit.Patient.Number,
                    VillageCode = x.Visit.Patient.VillageCode != null
                        ? x.Visit.Patient.VillageCode.Code
                        : null,
                })
                .ToListAsync(ct)
        ).ToDictionary(x => x.Id);

        await Send.OkAsync(
            [
                .. orders.Select(x =>
                    patients.TryGetValue(x.ConsultId, out var p)
                        ? OrderResponse.From(x, p.Name, Patient.FormatDisplayId(p.VillageCode, p.Number))
                        : OrderResponse.From(x)
                ),
            ],
            ct
        );
    }

    private static bool TryParseStatus(string value, out OrderStatus status)
    {
        switch (value.Trim().ToUpperInvariant())
        {
            case "PENDING":
                status = OrderStatus.Pending;
                return true;
            case "DISPENSED":
                status = OrderStatus.Dispensed;
                return true;
            case "CANCELLED":
                status = OrderStatus.Cancelled;
                return true;
            default:
                status = default;
                return false;
        }
    }
}
