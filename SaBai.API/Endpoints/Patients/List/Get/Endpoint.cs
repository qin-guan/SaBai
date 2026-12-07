using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Caching;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.List.Get;

public sealed class Endpoint(AppDbContext db, SharedReadCache cache, IServiceScopeFactory scopes)
    : Endpoint<Request, Response>
{
    /// <summary>What the unfiltered list is read from: a write to any of these refreshes it.</summary>
    internal static readonly Type[] DependsOn =
    [
        typeof(Patient),
        typeof(VillageCode),
        typeof(Visit),
        typeof(PatientTag),
        typeof(Tag),
    ];

    public override void Configure()
    {
        Get("/patients");
        Roles(StaffRoles.PatientOverview);
        Summary(s => s.Summary = "List patients");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        // Every device loads the whole list (patient pages, universal search), so that one is
        // shared between requests; filtered lists are read each time.
        var unfiltered =
            string.IsNullOrWhiteSpace(req.Name)
            && string.IsNullOrWhiteSpace(req.VillageCode)
            && string.IsNullOrWhiteSpace(req.Tag);
        var response = unfiltered
            ? await cache.GetOrReadAsync(
                "patients",
                DependsOn,
                scopes,
                (services, token) => ReadAsync(services.GetRequiredService<AppDbContext>(), req, token),
                ct
            )
            : await ReadAsync(db, req, ct);

        await Send.OkAsync(response, ct);
    }

    private static async Task<Response> ReadAsync(AppDbContext db, Request req, CancellationToken ct)
    {
        var query = db.Patients.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(req.Name))
        {
            var name = req.Name.Trim().ToLower();
            query = query.Where(x => x.Name.ToLower().Contains(name));
        }

        if (!string.IsNullOrWhiteSpace(req.VillageCode))
        {
            var code = req.VillageCode.Trim().ToLower();
            query = query.Where(x => x.VillageCode != null && x.VillageCode.Code.ToLower() == code);
        }

        if (!string.IsNullOrWhiteSpace(req.Tag))
        {
            var tag = req.Tag.Trim().ToUpperInvariant();
            query = query.Where(x =>
                db.PatientTags.Any(pt => pt.PatientId == x.Id && pt.Tag.NormalizedName == tag)
            );
        }

        var rows = await query
            .OrderBy(x => x.Id)
            .Select(x => new
            {
                x.Id,
                x.Number,
                x.Name,
                x.IdentificationNumber,
                x.ContactNo,
                x.Gender,
                x.DateOfBirth,
                x.DrugAllergy,
                x.HasPoorCard,
                x.HasBS2Card,
                x.HasSabaiCard,
                x.ToGetReport,
                x.VillageCodeId,
                VillageCode = x.VillageCode != null ? x.VillageCode.Code : null,
                x.PhotoStoredFileName,
                x.LatestFaceId,
            })
            .ToListAsync(ct);
        var patientIds = rows.Select(x => x.Id).ToArray();
        var latest = await LatestVisitsAsync(db, patientIds, ct);
        var tagsByPatient = await TagSync.LoadPatientTagsBulkAsync(db, patientIds, ct);

        var patients = rows.Select(x =>
            {
                latest.TryGetValue(x.Id, out var last);
                return new Item(
                    x.Id,
                    x.Name,
                    x.IdentificationNumber,
                    x.ContactNo,
                    x.Gender,
                    x.DateOfBirth,
                    x.DrugAllergy,
                    x.HasPoorCard,
                    x.HasBS2Card,
                    x.HasSabaiCard,
                    x.ToGetReport,
                    x.VillageCodeId,
                    x.VillageCode,
                    Patient.FormatDisplayId(x.VillageCode, x.Number),
                    Patient.FormatFilterString(x.VillageCode, x.Number, x.ContactNo, x.Name),
                    last?.Date,
                    last?.Id,
                    x.PhotoStoredFileName != null,
                    x.LatestFaceId != null,
                    tagsByPatient[x.Id].ToList()
                );
            })
            .ToList();

        return new Response(patients);
    }

    private static async Task<Dictionary<Guid, LatestVisit>> LatestVisitsAsync(
        AppDbContext db,
        Guid[] patientIds,
        CancellationToken ct
    )
    {
        if (patientIds.Length == 0)
        {
            return [];
        }

        var visits = await db
            .Visits.AsNoTracking()
            .Where(x => patientIds.Contains(x.PatientId))
            .Select(x => new LatestVisit(x.Id, x.PatientId, x.Date))
            .ToListAsync(ct);

        return visits
            .GroupBy(x => x.PatientId)
            .ToDictionary(
                g => g.Key,
                g => g.OrderByDescending(x => x.Date).ThenByDescending(x => x.Id).First()
            );
    }

    private sealed record LatestVisit(Guid Id, Guid PatientId, DateTimeOffset Date);
}
