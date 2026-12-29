using SaBai.API.Endpoints.Analytics.Daily.Get;

namespace SaBai.API.Endpoints.Analytics.DentalTreatments.Get;

/// <summary>Turns dental consultation rows into per-treatment counts for a range of days.</summary>
public static class TreatmentUsage
{
    /// <summary>A treatment marked done, with the date written beside it (if any).</summary>
    public sealed record Done(DentalTreatment Treatment, DateOnly? Date);

    /// <summary>A dental consultation and the treatments it marked done.</summary>
    /// <param name="SeenAt">When the consultation happened, for a treatment with no date of its own.</param>
    public sealed record ConsultRow(
        Guid PatientId,
        DateTimeOffset DateOfBirth,
        DateTimeOffset SeenAt,
        IReadOnlyList<Done> Treatments
    );

    /// <summary>
    /// A treatment counts on its own date, or else on the day of the consultation. Those outside
    /// <paramref name="days"/>, or for patients outside <paramref name="age"/> on that day, are ignored.
    /// </summary>
    public static (List<TreatmentStats> Treatments, int PatientsTreated) Summarise(
        DayBuckets days,
        int utcOffsetMinutes,
        AgeGroup age,
        IEnumerable<ConsultRow> consults
    )
    {
        var offset = TimeSpan.FromMinutes(utcOffsetMinutes);
        var given = consults
            .SelectMany(consult =>
                consult.Treatments.Select(done =>
                {
                    // Noon stands for a date without a time, so a birthday counts as the new age.
                    var at = done.Date is { } date
                        ? new DateTimeOffset(date.ToDateTime(new TimeOnly(12, 0)), offset)
                        : consult.SeenAt;
                    return (done.Treatment, consult.PatientId, consult.DateOfBirth, At: at, Day: days.IndexOf(at));
                })
            )
            // IndexOf is -1 outside the range.
            .Where(x => x.Day >= 0 && age.Includes(x.DateOfBirth, x.At))
            .ToList();

        var treatments = Enum.GetValues<DentalTreatment>()
            .Select(treatment =>
            {
                var mine = given.Where(x => x.Treatment == treatment).ToList();
                var byDay = new int[days.Count];
                foreach (var x in mine)
                {
                    byDay[x.Day]++;
                }

                return new TreatmentStats(
                    treatment,
                    mine.Count,
                    mine.Select(x => x.PatientId).Distinct().Count(),
                    [.. byDay]
                );
            })
            .ToList();

        return (treatments, given.Select(x => x.PatientId).Distinct().Count());
    }
}
