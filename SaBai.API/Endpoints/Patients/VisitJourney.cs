using Microsoft.EntityFrameworkCore;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients;

/// <summary>
/// Where a visit is in the clinic flow: vitals → vision → consult → dental
/// (optional) → pharmacy (optional). Lets staff see a patient's journey at a
/// glance without loading each station's record.
/// </summary>
/// <param name="Vitals">Vitals have been recorded: the visit's vitals hold at least one measurement. Registering a
/// child with child-health or puberty answers opens an empty vitals record to hang them on; that alone is not vitals
/// taken, so the patient stays in the vitals queue.</param>
/// <param name="Vision">An eyesight record exists.</param>
/// <param name="Consult">At least one consult has been recorded.</param>
/// <param name="Dental">A dental consult has been recorded.</param>
/// <param name="DentalReferred">A consult referred the patient to dental.</param>
/// <param name="PharmacyOrders">Medication orders from this visit's consults, excluding cancelled ones.</param>
/// <param name="PharmacyPending">Orders still waiting to be dispensed.</param>
/// <param name="VitalsAt">When the vitals record was first saved (null if unknown or no measurement yet).</param>
/// <param name="VisionAt">When the eyesight record was first saved (null if unknown).</param>
/// <param name="ConsultAt">When the first consult was recorded.</param>
/// <param name="DentalAt">When the dental consult was first saved (null if unknown).</param>
/// <param name="PharmacyAt">When the last order was dispensed.</param>
/// <param name="Abandoned">Staff closed the visit because the patient left before being seen everywhere; it is in no station's queue and cannot be resumed.</param>
/// <remarks>The timestamps let the client measure each station's throughput and estimate waits.</remarks>
public sealed record VisitJourney(
    bool Vitals,
    bool Vision,
    bool Consult,
    bool Dental,
    bool DentalReferred,
    int PharmacyOrders,
    int PharmacyPending,
    DateTimeOffset? VitalsAt,
    DateTimeOffset? VisionAt,
    DateTimeOffset? ConsultAt,
    DateTimeOffset? DentalAt,
    DateTimeOffset? PharmacyAt,
    bool Abandoned
)
{
    public static readonly VisitJourney Empty = new(
        false,
        false,
        false,
        false,
        false,
        0,
        0,
        null,
        null,
        null,
        null,
        null,
        false
    );

    /// <summary>Loads the journey of each visit in <paramref name="visitIds"/>, in two queries (the visits, then their measured vitals).</summary>
    public static async Task<Dictionary<Guid, VisitJourney>> ForVisitsAsync(
        IQueryable<Visit> visits,
        IReadOnlyCollection<Guid> visitIds,
        CancellationToken ct
    )
    {
        if (visitIds.Count == 0)
        {
            return [];
        }

        var rows = await visits
            .AsNoTracking()
            .Where(x => visitIds.Contains(x.Id))
            .Select(x => new
            {
                x.Id,
                Journey = new VisitJourney(
                    false, // Set below from the measured vitals.
                    x.Eyesight != null,
                    x.Consults.Any(),
                    x.DentalConsult != null,
                    x.Consults.Any(c =>
                        (c.ReferredFor != null && c.ReferredFor.ToLower().Contains("dental"))
                        || c.Referrals.Any(r => r.ReferredFor.ToLower().Contains("dental"))
                    ),
                    x.Consults.SelectMany(c => c.Orders)
                        .Count(o => o.Status != OrderStatus.Cancelled),
                    x.Consults.SelectMany(c => c.Orders).Count(o => o.Status == OrderStatus.Pending),
                    null, // Likewise.
                    x.Eyesight != null ? x.Eyesight.RecordedAt : null,
                    x.Consults.Min(c => (DateTimeOffset?)c.Date),
                    x.DentalConsult != null ? x.DentalConsult.RecordedAt : null,
                    x.Consults.SelectMany(c => c.Orders).Max(o => o.DispensedAt),
                    x.Status == Visit.AbandonedStatus
                ),
            })
            .ToListAsync(ct);

        // Only a record with a measurement is vitals taken (see Vitals.HasMeasurement).
        var measured = await visits
            .AsNoTracking()
            .Where(x => visitIds.Contains(x.Id) && x.Vitals != null)
            .Select(x => x.Vitals!)
            .Where(Domain.Vitals.HasMeasurement)
            .Select(x => new { x.VisitId, x.RecordedAt })
            .ToDictionaryAsync(x => x.VisitId, x => x.RecordedAt, ct);

        return rows.ToDictionary(
            x => x.Id,
            x => measured.TryGetValue(x.Id, out var vitalsAt)
                ? x.Journey with { Vitals = true, VitalsAt = vitalsAt }
                : x.Journey
        );
    }
}
