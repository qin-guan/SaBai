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
                "How many patients were registered, seen, and handled at each station "
                + "(vitals, vision, dental, consult, pharmacy, referrals) on each day, plus diagnoses "
                + "by category. Counts only, no patient data. Days start and end at "
                + "`utcOffsetMinutes` east of UTC. `age` narrows every count to patients under 18 or "
                + "aged 18 and over on the day of the record.";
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

        var age = req.Age ?? AgeGroup.All;
        // Each row carries the patient's date of birth, so the age group is decided on the day of the record.
        var registrations = Aged(
            age,
            await db
                .Patients.AsNoTracking()
                .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
                .Select(x => new Timed(x.CreatedAt, x.DateOfBirth))
                .ToListAsync(ct)
        );
        // A patient checked in twice on one day (a duplicate visit) is still one patient seen.
        var visits = (
            await db
                .Visits.AsNoTracking()
                .Where(x => x.Date >= start && x.Date < end)
                .Select(x => new { x.Date, x.PatientId, x.Patient.DateOfBirth, x.Patient.Gender })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.Date))
            .ToList();
        var vitals = Aged(
            age,
            await db
                .Vitals.AsNoTracking()
                .Where(Domain.Vitals.HasMeasurement)
                .Where(x => x.RecordedAt >= start && x.RecordedAt < end)
                .Select(x => new Timed(x.RecordedAt!.Value, x.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        var eyesight = Aged(
            age,
            await db
                .Eyesights.AsNoTracking()
                .Where(x => x.RecordedAt >= start && x.RecordedAt < end)
                .Select(x => new Timed(x.RecordedAt!.Value, x.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        var dental = Aged(
            age,
            await db
                .DentalConsults.AsNoTracking()
                .Where(x => x.RecordedAt >= start && x.RecordedAt < end)
                .Select(x => new Timed(x.RecordedAt!.Value, x.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        var consultDates = Aged(
            age,
            await db
                .Consults.AsNoTracking()
                .Where(x => x.Date >= start && x.Date < end)
                .Select(x => new Timed(x.Date, x.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        var diagnoses = (
            await db
                .Diagnoses.AsNoTracking()
                .Where(x => x.Consult.Date >= start && x.Consult.Date < end)
                .Select(x => new
                {
                    x.Consult.Date,
                    x.Category,
                    x.Consult.Visit.Patient.DateOfBirth,
                })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.Date))
            .ToList();
        var referralsCreated = Aged(
            age,
            await db
                .Referrals.AsNoTracking()
                .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
                .Select(x => new Timed(x.CreatedAt, x.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        // A patient's age group on a bus run is the one they had when the referral was raised.
        var referralsOut = (
            await db
                .Referrals.AsNoTracking()
                .Where(x =>
                    x.ReferralRun != null && x.ReferralRun.Date >= from && x.ReferralRun.Date <= to
                )
                .Select(x => new
                {
                    x.ReferralRun!.Date,
                    x.CreatedAt,
                    x.Visit.Patient.DateOfBirth,
                })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.CreatedAt))
            .Select(x => x.Date)
            .ToList();
        var ordersPlaced = Aged(
            age,
            await db
                .Orders.AsNoTracking()
                .Where(x => x.CreatedAt >= start && x.CreatedAt < end)
                .Select(x => new Timed(x.CreatedAt, x.Consult.Visit.Patient.DateOfBirth))
                .ToListAsync(ct)
        );
        var dispensed = (
            await db
                .Orders.AsNoTracking()
                .Where(x =>
                    x.Status == OrderStatus.Dispensed
                    && x.DispensedAt >= start
                    && x.DispensedAt < end
                )
                .Select(x => new
                {
                    At = x.DispensedAt!.Value,
                    x.Quantity,
                    x.Consult.Visit.Patient.DateOfBirth,
                })
                .ToListAsync(ct)
        )
            .Where(x => age.Includes(x.DateOfBirth, x.At))
            .ToList();

        var n = b.Count;
        var diagnosesByDay = Count(b, diagnoses.Select(x => x.Date));
        var perDay = new
        {
            Registrations = Count(b, registrations),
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
            // Each patient once, however many days they came.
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

        // Each patient once, like the patients-seen total.
        var seenByGender = visits
            .GroupBy(x => x.PatientId)
            .Select(g => g.First().Gender)
            .ToList();
        var genders = new GenderStats(
            seenByGender.Count(x => x == Gender.Male),
            seenByGender.Count(x => x == Gender.Female)
        );

        await Send.OkAsync(
            new Response(from, to, offset, age, days, totals, categories, genders),
            ct
        );
    }

    /// <summary>When something happened, and the date of birth of the patient it happened to.</summary>
    private sealed record Timed(DateTimeOffset At, DateTimeOffset DateOfBirth);

    private static List<DateTimeOffset> Aged(AgeGroup age, List<Timed> rows) =>
        rows.Where(x => age.Includes(x.DateOfBirth, x.At)).Select(x => x.At).ToList();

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
