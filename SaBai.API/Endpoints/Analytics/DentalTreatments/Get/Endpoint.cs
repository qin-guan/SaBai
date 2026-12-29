using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Endpoints.Analytics.Daily.Get;
using DailyEndpoint = SaBai.API.Endpoints.Analytics.Daily.Get.Endpoint;

namespace SaBai.API.Endpoints.Analytics.DentalTreatments.Get;

public sealed class Endpoint(AppDbContext db, TimeProvider clock) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Get("/analytics/dental-treatments");
        Roles(StaffRoles.AnalyticsRead);
        Summary(s =>
        {
            s.Summary = "How many of each dental treatment were given";
            s.Description =
                "Fluoride, sealant, SDF and scaling marked done at the dental station: how often "
                + "(total and per day) and to how many patients. A treatment counts on its recorded "
                + "date, or the day of the consultation if it has none. Counts only, no patient data. "
                + "Days use `utcOffsetMinutes` east of UTC. `age` limits counts to under 18 or 18 and "
                + "over on the day of the treatment.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var offset = req.UtcOffsetMinutes ?? 0;
        var to = req.To ?? DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime.AddMinutes(offset));
        var from = req.From ?? to.AddDays(1 - DailyEndpoint.DefaultDays);
        if (to < from || to.DayNumber - from.DayNumber >= DailyEndpoint.MaxDays)
        {
            throw new BadRequestException($"The range must be 1 to {DailyEndpoint.MaxDays} days.");
        }

        var days = new DayBuckets(from, to, offset);
        var (start, end) = (days.StartUtc, days.EndUtc);

        var rows = await db
            .DentalConsults.AsNoTracking()
            .Where(x =>
                x.FluorideDone == true
                || x.SealantDone == true
                || x.SdfDone == true
                || x.ScalingDone == true
            )
            // Seen in the range, or carrying a treatment date in it (which can differ).
            .Where(x =>
                (x.RecordedAt >= start && x.RecordedAt < end)
                || (x.RecordedAt == null && x.Visit.Date >= start && x.Visit.Date < end)
                || (x.FluorideDate >= from && x.FluorideDate <= to)
                || (x.SealantDate >= from && x.SealantDate <= to)
                || (x.SdfDate >= from && x.SdfDate <= to)
                || (x.ScalingDate >= from && x.ScalingDate <= to)
            )
            .Select(x => new
            {
                x.Visit.PatientId,
                x.Visit.Patient.DateOfBirth,
                x.RecordedAt,
                VisitDate = x.Visit.Date,
                x.FluorideDone,
                x.FluorideDate,
                x.SealantDone,
                x.SealantDate,
                x.SdfDone,
                x.SdfDate,
                x.ScalingDone,
                x.ScalingDate,
            })
            .ToListAsync(ct);

        var consults = rows.Select(x => new TreatmentUsage.ConsultRow(
            x.PatientId,
            x.DateOfBirth,
            x.RecordedAt ?? x.VisitDate,
            new (DentalTreatment Treatment, bool? IsDone, DateOnly? Date)[]
            {
                (DentalTreatment.Fluoride, x.FluorideDone, x.FluorideDate),
                (DentalTreatment.Sealant, x.SealantDone, x.SealantDate),
                (DentalTreatment.Sdf, x.SdfDone, x.SdfDate),
                (DentalTreatment.Scaling, x.ScalingDone, x.ScalingDate),
            }
                .Where(t => t.IsDone == true)
                .Select(t => new TreatmentUsage.Done(t.Treatment, t.Date))
                .ToList()
        ));

        var age = req.Age ?? AgeGroup.All;
        var (treatments, patientsTreated) = TreatmentUsage.Summarise(days, offset, age, consults);

        await Send.OkAsync(new Response(from, to, offset, age, treatments, patientsTreated), ct);
    }
}
