using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Push;

namespace SaBai.API.Endpoints.Orders.Create.Post;

public sealed class Endpoint(AppDbContext db, PushNotifier notifier) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Post("/orders");
        Roles(StaffRoles.DoctorWork);
        Summary(s =>
            s.Summary = "Place a medication order for an active ingredient and reserve its stock (earliest expiry first)"
        );
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        await db.Consults.FirstOrNotFoundAsync(
            x => x.Id == req.ConsultId,
            "Consult was not found.",
            ct
        );

        var existing = await db.Orders.FindExistingAsync(
            req.Id,
            x => x.ConsultId == req.ConsultId,
            ct
        );
        var orderId = existing?.Id;
        var placed = existing is null;
        if (orderId is null)
        {
            await db.MedicationActiveIngredients.FirstOrNotFoundAsync(
                x => x.Id == req.MedicationActiveIngredientId,
                "Medication ingredient was not found.",
                ct
            );
            orderId = await OrderLifecycle.RunAsync(
                db,
                async token =>
                {
                    var order = new SaBai.API.Domain.Order
                    {
                        Id = req.Id ?? Guid.CreateVersion7(),
                        ConsultId = req.ConsultId,
                        MedicationActiveIngredientId = req.MedicationActiveIngredientId,
                        Quantity = req.Quantity,
                        DosageInstructions = req.DosageInstructions.Trim(),
                        Remarks = string.IsNullOrWhiteSpace(req.Remarks) ? null : req.Remarks.Trim(),
                        CreatedAt = DateTimeOffset.UtcNow,
                    };
                    await OrderLifecycle.PlaceAsync(db, order, token);
                    return order.Id;
                },
                ct
            );
        }

        if (placed)
        {
            // The patient's number identifies them to the pharmacy, but their name stays out: it
            // would show on a lock screen.
            var patient = await db
                .Consults.AsNoTracking()
                .Where(x => x.Id == req.ConsultId)
                .Select(x => new
                {
                    x.Visit.Patient.Number,
                    VillageCode = x.Visit.Patient.VillageCode != null
                        ? x.Visit.Patient.VillageCode.Code
                        : null,
                })
                .FirstOrDefaultAsync(ct);
            var body = patient is null
                ? "An order is waiting to be dispensed."
                : $"An order for patient {Patient.FormatDisplayId(patient.VillageCode, patient.Number)} is waiting to be dispensed.";
            await notifier.NotifyRoleAsync(
                StaffRoles.Pharmacist,
                StaffNotificationKind.Order,
                new PushNotification(
                    "New medication order",
                    body,
                    Url: "/orders",
                    Tag: $"order-{orderId}"
                ),
                ct
            );
        }

        var details = await db
            .Orders.AsNoTracking()
            .Where(x => x.Id == orderId)
            .Select(OrderDetails.Projection)
            .FirstAsync(ct);
        await Send.CreatedAtAsync<Get.Endpoint>(
            new { Id = orderId },
            Response.From(details),
            cancellation: ct
        );
    }
}
