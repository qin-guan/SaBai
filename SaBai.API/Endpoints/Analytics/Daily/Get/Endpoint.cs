using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Analytics.Daily.Get;

public sealed class Endpoint(AppDbContext db, TimeProvider clock)
    : Endpoint<Request, Response>
{
    public const int DefaultDays = 14;
    public const int MaxDays = 93;

    public override void Configure()
    {
        Get("/analytics/daily");
        Roles(StaffRoles.AnalyticsRead);
        Summary(s =>
        {
            s.Summary = "Per-day clinic activity";
            s.Description =
                "How many patients were registered, checked in, and handled at each station "
                + "(vitals, vision, dental, consult, pharmacy, referrals) on each day, plus diagnoses "
                + "by category. Counts only, no patient data. Days start and end at "
                + "`utcOffsetMinutes` east of UTC.";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var offset = req.UtcOffsetMinutes ?? 0;
        var to = req.To ?? DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime.AddMinutes(offset));
        var from = req.From ?? to.AddDays(1 - DefaultDays);
        if (to < from || to.DayNumber - from.DayNumber >= MaxDays)
        {
            throw new BadRequestException(
                $"The range must be 1 to {MaxDays} days."
            );
        }

        var b = new DayBuckets(from, to, offset);
        var (start, end) = (b.StartUtc, b.EndUtc);

        var registrations = await db
            .Patients.AsNoTracking()
            .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .Select(x => x.CreatedAt)
            .ToListAsync(ct);
        var visits = await db
            .Visits.AsNoTracking()
            .Where(x => x.Date >= start && x.Date < end)
            .Select(x => new { x.Date, x.PatientId })
            .ToListAsync(ct);
        var vitals = await RecordedAsync(db.Vitals.Select(x => x.RecordedAt), start, end, ct);
        var eyesight = await RecordedAsync(db.Eyesights.Select(x => x.RecordedAt), start, end, ct);
        var dental = await RecordedAsync(
            db.DentalConsults.Select(x => x.RecordedAt),
            start,
            end,
            ct
        );
        var consultDates = await db
            .Consults.AsNoTracking()
            .Where(x => x.Date >= start && x.Date < end)
            .Select(x => x.Date)
            .ToListAsync(ct);
        var diagnoses = await db
            .Diagnoses.AsNoTracking()
            .Where(x => x.Consult.Date >= start && x.Consult.Date < end)
            .Select(x => new { x.Consult.Date, x.Category })
            .ToListAsync(ct);
        var referralsCreated = await db
            .Referrals.AsNoTracking()
            .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .Select(x => x.CreatedAt)
            .ToListAsync(ct);
        var referralsOut = await db
            .Referrals.AsNoTracking()
            .Where(x => x.ReferralRun != null && x.ReferralRun.Date >= from && x.ReferralRun.Date <= to)
            .Select(x => x.ReferralRun!.Date)
            .ToListAsync(ct);
        var ordersPlaced = await db
            .Orders.AsNoTracking()
            .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .Select(x => x.CreatedAt)
            .ToListAsync(ct);
        var dispensed = await db
            .Orders.AsNoTracking()
            .Where(x =>
                x.Status == OrderStatus.Dispensed
                && x.DispensedAt >= start
                && x.DispensedAt < end
            )
            .Select(x => new { At = x.DispensedAt!.Value, x.Quantity })
            .ToListAsync(ct);

        var n = b.Count;
        var diagnosesByDay = Count(b, diagnoses.Select(x => x.Date));
        var perDay = new
        {
            Registrations = Count(b, registrations),
            Visits = Count(b, visits.Select(x => x.Date)),
            PatientsSeen = DistinctPerDay(b, visits.Select(x => (x.Date, x.PatientId))),
            Vitals = Count(b, vitals),
            Eyesight = Count(b, eyesight),
            Dental = Count(b, dental),
            Consults = Count(b, consultDates),
            Diagnoses = diagnosesByDay,
            ReferralsCreated = Count(b, referralsCreated),
            ReferralsOut = CountDays(b, referralsOut),
            OrdersPlaced = Count(b, ordersPlaced),
            OrdersDispensed = Count(b, dispensed.Select(x => x.At)),
            UnitsDispensed = SumPerDay(b, dispensed.Select(x => (x.At, x.Quantity))),
        };

        var days = Enumerable
            .Range(0, n)
            .Select(i => new DayStats(
                b.DateAt(i),
                perDay.Registrations[i],
                perDay.Visits[i],
                perDay.PatientsSeen[i],
                perDay.Vitals[i],
                perDay.Eyesight[i],
                perDay.Dental[i],
                perDay.Consults[i],
                perDay.Diagnoses[i],
                perDay.ReferralsCreated[i],
                perDay.ReferralsOut[i],
                perDay.OrdersPlaced[i],
                perDay.OrdersDispensed[i],
                perDay.UnitsDispensed[i]
            ))
            .ToList();

        var totals = new DayStats(
            from,
            days.Sum(x => x.Registrations),
            days.Sum(x => x.Visits),
            visits.Select(x => x.PatientId).Distinct().Count(),
            days.Sum(x => x.Vitals),
            days.Sum(x => x.Eyesight),
            days.Sum(x => x.Dental),
            days.Sum(x => x.Consults),
            days.Sum(x => x.Diagnoses),
            days.Sum(x => x.ReferralsCreated),
            days.Sum(x => x.ReferralsOut),
            days.Sum(x => x.OrdersPlaced),
            days.Sum(x => x.OrdersDispensed),
            days.Sum(x => x.UnitsDispensed)
        );

        var categories = diagnoses
            .GroupBy(x => x.Category)
            .Select(g =>
            {
                var byDay = Count(b, g.Select(x => x.Date));
                return new DiagnosisCategoryStats(g.Key, byDay.Sum(), [.. byDay]);
            })
            .OrderByDescending(x => x.Total)
            .ThenBy(x => x.Category)
            .ToList();

        await Send.OkAsync(new Response(from, to, offset, days, totals, categories), ct);
    }

    private static async Task<List<DateTimeOffset>> RecordedAsync(
        IQueryable<DateTimeOffset?> source,
        DateTimeOffset start,
        DateTimeOffset end,
        CancellationToken ct
    ) =>
        await source
            .Where(x => x >= start && x < end)
            .Select(x => x!.Value)
            .ToListAsync(ct);

    private static int[] Count(DayBuckets b, IEnumerable<DateTimeOffset> times)
    {
        var counts = new int[b.Count];
        foreach (var at in times)
        {
            if (b.IndexOf(at) is var i and >= 0)
            {
                counts[i]++;
            }
        }

        return counts;
    }

    private static int[] CountDays(DayBuckets b, IEnumerable<DateOnly> dates)
    {
        var counts = new int[b.Count];
        foreach (var date in dates)
        {
            if (b.IndexOf(date) is var i and >= 0)
            {
                counts[i]++;
            }
        }

        return counts;
    }

    private static int[] SumPerDay(DayBuckets b, IEnumerable<(DateTimeOffset At, int Amount)> rows)
    {
        var sums = new int[b.Count];
        foreach (var (at, amount) in rows)
        {
            if (b.IndexOf(at) is var i and >= 0)
            {
                sums[i] += amount;
            }
        }

        return sums;
    }

    private static int[] DistinctPerDay(
        DayBuckets b,
        IEnumerable<(DateTimeOffset At, Guid PatientId)> rows
    )
    {
        var seen = new HashSet<Guid>[b.Count];
        foreach (var (at, patientId) in rows)
        {
            if (b.IndexOf(at) is var i and >= 0)
            {
                (seen[i] ??= []).Add(patientId);
            }
        }

        return seen.Select(x => x?.Count ?? 0).ToArray();
    }
}
