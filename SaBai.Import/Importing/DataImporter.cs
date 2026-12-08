using SaBai.API.Sync;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.Import.Upstream;
using Ids = SaBai.API.Sync.DeterministicIds;

namespace SaBai.Import.Importing;

/// <summary>
/// Phase 1: upserts an <see cref="UpstreamSnapshot"/> into the SaBai database through
/// <see cref="AppDbContext"/> (tracked entities, the same save hooks as the API), parents before
/// children. Every row's id is derived from its upstream table and id, so a re-run updates
/// changed rows and skips unchanged ones. A row that fails is reported and the rest continue;
/// its children are reported as failed too. With <c>dryRun</c> everything is mapped and checked
/// against the database, but nothing is saved.
/// </summary>
public sealed class DataImporter(IServiceProvider services, ImportReport report, bool dryRun, Action<string> log)
{
    /// <summary>
    /// Rows per round of "read what is already here, save what changed": two statements' worth
    /// of round trips however many rows are in it, so large chunks keep the import off the network.
    /// </summary>
    private const int ChunkSize = 1000;

    /// <summary>Upstream village id → SaBai id (normally the derived id; see village stage).</summary>
    private readonly Dictionary<int, Guid> _villages = [];
    private readonly HashSet<Guid> _present = [];

    /// <summary>Upstream user id → staff account here (see <see cref="UsersAsync"/>).</summary>
    private readonly Dictionary<Guid, Guid> _users = [];
    /// <summary>Upstream referral run id → bus run here (normally the derived id; see runs stage).</summary>
    private readonly Dictionary<int, Guid> _runs = [];
    /// <summary>Imported upstream dental rows by id, and per visit the one SaBai keeps (see <see cref="DentalAsync"/>).</summary>
    private readonly Dictionary<int, UpDental> _dental = [];
    private readonly Dictionary<int, int> _keptDentalOfVisit = [];
    private Guid _importUser;
    private readonly DateTimeOffset _now = DateTimeOffset.UtcNow;
    private int _emptyStock;

    /// <summary>What the orders become; worked out first because the stock stage depends on it.</summary>
    private OrderPlan _plan = OrderPlan.Empty;

    public async Task RunAsync(UpstreamSnapshot up, CancellationToken ct)
    {
        await using (var scope = services.CreateAsyncScope())
        {
            _importUser = await ImportActor.EnsureUserAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), dryRun, ct);
        }

        using var actor = ImportActor.Begin("data", _importUser);
        var visitDates = up.Visits.ToDictionary(x => x.Id, x => x.Date);

        // What this source cannot read, and data held in columns SaBai has no counterpart for.
        foreach (var note in up.Notes)
        {
            report.Note(note);
        }

        _plan = OrderPlanner.Plan(up);
        await UsersAsync(up, ct);
        await VillagesAsync(up.VillageCodes, ct);
        await PatientsAsync(up.Patients, up.Visits, ct);

        await StageAsync("visits", up.Visits, x => x.Id.ToString(), x => Ids.Visit(x.Id), (AppDbContext db, UpVisit x, Visit? visit) =>
        {
            Require(Ids.Patient(x.PatientId), "patient", x.PatientId);
            if (!_villages.TryGetValue(x.VillageCodeId, out var village))
            {
                throw new MappingException($"village code {x.VillageCodeId} was not imported");
            }

            var isNew = visit is null;
            visit ??= new Visit { Id = Ids.Visit(x.Id), Status = Visit.StartedStatus };
            UpstreamMapper.Apply(x, visit, village);
            return Track(db, visit, isNew);
        }, ct);

        await StageAsync("vitals", up.Vitals, x => x.Id.ToString(), x => Ids.Vitals(x.Id), (AppDbContext db, UpVitals x, Vitals? vitals) =>
        {
            Require(Ids.Visit(x.VisitId), "visit", x.VisitId);
            var isNew = vitals is null;
            vitals ??= new Vitals { Id = Ids.Vitals(x.Id) };
            UpstreamMapper.Apply(x, vitals, visitDates[x.VisitId]);
            return Track(db, vitals, isNew);
        }, ct);

        await StageAsync("puberty", up.Puberty, x => x.Id.ToString(), x => Ids.Puberty(x.Id), (AppDbContext db, UpPuberty x, PubertyAssessment? puberty) =>
        {
            Require(Ids.Vitals(x.VitalId), "vitals", x.VitalId);
            var isNew = puberty is null;
            puberty ??= new PubertyAssessment { Id = Ids.Puberty(x.Id) };
            UpstreamMapper.Apply(x, puberty);
            return Track(db, puberty, isNew);
        }, ct);

        if (up.ChildVitals is { } childVitals)
        {
            await StageAsync("child vitals", childVitals, x => x.Id.ToString(), x => Ids.ChildVitals(x.Id), (AppDbContext db, UpChildVitals x, ChildVitals? child) =>
            {
                Require(Ids.Vitals(x.VitalId), "vitals", x.VitalId);
                var isNew = child is null;
                child ??= new ChildVitals { Id = Ids.ChildVitals(x.Id) };
                UpstreamMapper.Apply(x, child);
                return Track(db, child, isNew);
            }, ct);
        }

        await StageAsync("eyesight", up.Eyesight, x => x.Id.ToString(), x => Ids.Eyesight(x.Id), (AppDbContext db, UpEyesight x, Eyesight? eyesight) =>
        {
            Require(Ids.Visit(x.VisitId), "visit", x.VisitId);
            var isNew = eyesight is null;
            eyesight ??= new Eyesight { Id = Ids.Eyesight(x.Id) };
            UpstreamMapper.Apply(x, eyesight, visitDates[x.VisitId]);
            return Track(db, eyesight, isNew);
        }, ct);

        // Upstream keeps the referral summary on the referrals only; SaBai also keeps it on the consult.
        var referralsByConsult = up.Referrals.Where(x => x.ConsultId is not null).ToLookup(x => x.ConsultId!.Value);
        // Upstream's referral row only has its consult; SaBai also keeps the consult's visit on the referral.
        var visitOfConsult = up.Consults.ToDictionary(x => x.Id, x => x.VisitId);
        await StageAsync("consults", up.Consults, x => x.Id.ToString(), x => Ids.Consult(x.Id), (AppDbContext db, UpConsult x, Consult? consult) =>
        {
            Require(Ids.Visit(x.VisitId), "visit", x.VisitId);
            var isNew = consult is null;
            consult ??= new Consult { Id = Ids.Consult(x.Id) };
            UpstreamMapper.Apply(x, consult, _users.TryGetValue(x.DoctorId, out var doctor)
                ? doctor
                : throw new MappingException($"its doctor {x.DoctorId} has no staff account"),
                UpstreamMapper.ConsultSummary(referralsByConsult[x.Id]));
            return Track(db, consult, isNew);
        }, ct);

        var diagnoses = up.Consults.SelectMany(x => x.Diagnoses ?? []).ToList();
        report.Fetched("diagnoses", diagnoses.Count);
        await StageAsync("diagnoses", diagnoses, x => x.Id.ToString(), x => Ids.Diagnosis(x.Id), (AppDbContext db, UpDiagnosis x, Diagnosis? diagnosis) =>
        {
            Require(Ids.Consult(x.ConsultId), "consult", x.ConsultId);
            var isNew = diagnosis is null;
            diagnosis ??= new Diagnosis { Id = Ids.Diagnosis(x.Id), Details = "" };
            UpstreamMapper.Apply(x, diagnosis);
            return Track(db, diagnosis, isNew);
        }, ct, countFetched: false);

        if (up.Dental is { } dental)
        {
            await DentalAsync(dental, up.Referrals, visitDates, ct);
        }

        // Upstream referrals without a consult are dental referrals; the first (lowest id) of each dental consult
        // also takes the priority and recommended facility upstream keeps on the dental row.
        var firstOfDental = up.Referrals.Where(x => x.ConsultId is null)
            .Select(x => (Referral: x, Dental: DentalOf(x)))
            .Where(x => x.Dental is not null)
            .GroupBy(x => x.Dental!.Value)
            .ToDictionary(g => g.Min(x => x.Referral.Id), g => g.Key);

        await StageAsync("referral partners", up.ReferralPartners, x => x.Id.ToString(), x => Ids.ReferralPartner(x.Id), (AppDbContext db, UpReferralPartner x, ReferralPartner? partner) =>
        {
            var isNew = partner is null;
            partner ??= new ReferralPartner { Id = Ids.ReferralPartner(x.Id), Name = "" };
            UpstreamMapper.Apply(x, partner);
            return Track(db, partner, isNew);
        }, ct);

        await RunsAsync(up.ReferralRuns, ct);

        // A database imported before upstream's migration 0046 has each dental referral as the one made from its dental
        // row's columns (Ids.DentalReferral). Now that upstream has a referrals row for it, that row updates the
        // referral already here instead of adding a second one (and keeps what SaBai did with it).
        HashSet<Guid> fromColumns;
        await using (var scope = services.CreateAsyncScope())
        {
            var candidates = firstOfDental.Values.Select(Ids.DentalReferral).ToArray();
            fromColumns = [.. await scope.ServiceProvider.GetRequiredService<AppDbContext>().Referrals.AsNoTracking()
                .Where(r => candidates.Contains(r.Id))
                .Select(r => r.Id)
                .ToListAsync(ct)];
        }

        Guid ReferralKey(UpReferral x) =>
            firstOfDental.TryGetValue(x.Id, out var ofDental) && fromColumns.Contains(Ids.DentalReferral(ofDental))
                ? Ids.DentalReferral(ofDental)
                : Ids.Referral(x.Id);
        if (fromColumns.Count > 0)
        {
            report.Note(
                $"{fromColumns.Count} dental referral(s) imported earlier from their dental row's columns are now updated from "
                    + "upstream's referrals rows for them (migration 0046), not imported a second time");
        }

        var missingPartner = new HashSet<int>();
        var missingRun = new HashSet<int>();
        await StageAsync("referrals", up.Referrals, x => x.Id.ToString(), ReferralKey, (AppDbContext db, UpReferral x, Referral? referral) =>
        {
            int? dentalId = null;
            Guid visit;
            if (x.ConsultId is { } consultId)
            {
                Require(Ids.Consult(consultId), "consult", consultId);
                visit = Ids.Visit(visitOfConsult.TryGetValue(consultId, out var consultVisit)
                    ? consultVisit
                    : throw new MappingException($"its consult {consultId} was not imported"));
            }
            else
            {
                dentalId = DentalOf(x) ?? throw new MappingException(
                    x.DentalId is { } d ? $"it has no consult and its dental record {d} was not imported"
                    : x.VisitId is { } v ? $"it has no consult and its visit {v} has no imported dental record"
                    : "it has no consult and nothing links it to a dental record");
                Require(Ids.Dental(dentalId.Value), "dental consult", dentalId.Value);
                visit = Ids.Visit(_dental[dentalId.Value].VisitId!.Value);
            }

            var isNew = referral is null;
            if (!isNew && dentalId is { } fromDental && referral!.Id == Ids.DentalReferral(fromDental))
            {
                // Imported earlier from the dental row's columns: only what those columns hold is refreshed, as the
                // dental referrals stage does, so what staff did with it here (state, booth, run, money) stays.
                UpstreamMapper.ApplyDentalReferral(_dental[fromDental], referral, null);
                return Track(db, referral, isNew);
            }

            referral ??= new Referral { Id = ReferralKey(x), ReferredFor = "" };

            // The partner and the run are optional links: one upstream did not return (an older
            // route set) is left unset and counted, rather than failing the whole referral.
            Guid? partner = x.ReferredToId is { } partnerId ? Ids.ReferralPartner(partnerId) : null;
            if (partner is { } p && !_present.Contains(p))
            {
                partner = null;
                lock (missingPartner)
                {
                    missingPartner.Add(x.Id);
                }
            }

            Guid? run = x.ReferralRunId is { } runId && _runs.TryGetValue(runId, out var mapped) ? mapped : null;
            if (x.ReferralRunId is not null && (run is null || !_present.Contains(run.Value)))
            {
                run = null;
                lock (missingRun)
                {
                    missingRun.Add(x.Id);
                }
            }

            UpstreamMapper.Apply(x, referral, new UpstreamMapper.ReferralLinks(
                partner, run, Member(x.MemberInChargeId), Member(x.MemberOnRunId), Member(x.MemberWhoPaidId),
                visit, dentalId is { } dentalConsult ? Ids.Dental(dentalConsult) : null));
            if (dentalId is { } ofDental && firstOfDental.ContainsKey(x.Id))
            {
                UpstreamMapper.ApplyDentalReferralExtras(_dental[ofDental], referral);
            }

            return Track(db, referral, isNew);
        }, ct);
        if (missingPartner.Count > 0)
        {
            report.Note($"{missingPartner.Count} referral(s) name a referral partner that was not imported: imported without a partner");
        }

        if (missingRun.Count > 0)
        {
            report.Note($"{missingRun.Count} referral(s) are on a referral run that was not imported: imported without a run");
        }

        if (up.ReferralRuns.Count + up.ReferralPartners.Count + up.VillageCodes.Count + up.Referrals.Count > 0)
        {
            report.Note(
                "upstream updated_at (village_codes, referral_partners, referral_runs, referrals) is not carried over: "
                    + "SaBai stamps UpdatedAt with the time of the save, here the import; created_at is kept"
            );
        }

        await StageAsync("ingredients", up.Ingredients, x => x.Id.ToString(), x => Ids.Ingredient(x.Id), (AppDbContext db, UpIngredient x, MedicationActiveIngredient? ingredient) =>
        {
            var isNew = ingredient is null;
            ingredient ??= new MedicationActiveIngredient { Id = Ids.Ingredient(x.Id), Name = "", UnitOfMeasurement = "" };
            UpstreamMapper.Apply(x, ingredient);
            return Track(db, ingredient, isNew);
        }, ct);

        await StageAsync("brands", up.Brands, x => x.Id.ToString(), x => Ids.Brand(x.Id), (AppDbContext db, UpBrand x, MedicationBrand? brand) =>
        {
            Require(Ids.Ingredient(x.ActiveIngredientId), "ingredient", x.ActiveIngredientId);
            var isNew = brand is null;
            brand ??= new MedicationBrand { Id = Ids.Brand(x.Id), Name = "" };
            UpstreamMapper.Apply(x, brand);
            return Track(db, brand, isNew);
        }, ct);

        // Orders that upstream has resolved since an earlier run (approved or cancelled while SaBai
        // still has them pending) are resolved here first, so their reservations are released or
        // dispensed before the stock stage adjusts quantities.
        var existingOrders = await ReportOrderPlanAsync(up, ct);
        // "Pending here" means the order exists here and is pending. (GetValueOrDefault would read an order that
        // is not in SaBai yet as Pending, the enum's default, and send it through this stage before its batches exist.)
        bool IsPendingHere(PlannedOrder x) => existingOrders.TryGetValue(Ids.Order(x.Id), out var status) && status == OrderStatus.Pending;
        await OrdersStageAsync([.. _plan.Orders.Where(x => x.Status != OrderStatus.Pending && IsPendingHere(x))], ct);

        await StageAsync("stock", up.Stock, x => x.Id.ToString(), x => Ids.Stock(x.Id), (AppDbContext db, UpStock x, MedicationStock? stock) => ApplyStock(db, x, stock), ct);
        if (_emptyStock > 0)
        {
            report.Note($"{_emptyStock} upstream stock row(s) with quantity 0 (parents of split batches) not imported");
        }

        // The batches exist now: orders take their reservations (and dispensings) from them.
        await OrdersStageAsync([.. _plan.Orders.Where(x => !(x.Status != OrderStatus.Pending && IsPendingHere(x)))], ct);
        await VerifyOrdersAsync(up, ct);

        var senders = up.Broadcasts.Where(x => x.CreatedBy is not null)
            .GroupBy(x => x.CreatedBy!.Value)
            .ToDictionary(g => g.Key, g => g.Select(b => b.SenderName).FirstOrDefault(n => n is not null));
        await StageAsync("broadcasts", up.Broadcasts, x => x.Id.ToString(), x => Ids.Broadcast(x.Id), (AppDbContext db, UpBroadcast x, Broadcast? broadcast) =>
        {
            var isNew = broadcast is null;
            broadcast ??= new Broadcast { Id = Ids.Broadcast(x.Id), Title = "", Body = "" };
            var sender = x.SenderName ?? (x.CreatedBy is { } by ? senders.GetValueOrDefault(by) ?? PlaceholderName(by) : null);
            UpstreamMapper.Apply(x, broadcast, sender);
            return Track(db, broadcast, isNew);
        }, ct);
    }

    /// <summary>
    /// Upstream has no query that returns its <c>users</c> table; consults (doctorId) and
    /// broadcasts (createdBy, senderName) only carry user ids. Each distinct upstream user gets a
    /// placeholder staff account that cannot sign in, named after the broadcast sender name when
    /// one is known. Existing accounts are left as they are (an admin may have renamed them).
    /// </summary>
    private async Task UsersAsync(UpstreamSnapshot up, CancellationToken ct)
    {
        var names = up.Broadcasts.Where(x => x.CreatedBy is not null && x.SenderName is not null)
            .GroupBy(x => x.CreatedBy!.Value)
            .ToDictionary(g => g.Key, g => g.First().SenderName!);
        // The database source reads upstream's users table: its names take precedence.
        foreach (var user in up.Users ?? [])
        {
            if (!string.IsNullOrWhiteSpace(user.Name))
            {
                names[user.Id] = user.Name.Trim();
            }
        }
        var ids = up.Consults.Select(x => x.DoctorId)
            .Concat(up.Broadcasts.Where(x => x.CreatedBy is not null).Select(x => x.CreatedBy!.Value))
            .Concat(up.Referrals.SelectMany(x => new[] { x.MemberInChargeId, x.MemberOnRunId, x.MemberWhoPaidId })
                .Where(x => x is not null).Select(x => x!.Value))
            // Who dispensed an approved order (from upstream's stock change log).
            .Concat(_plan.Orders.Where(x => x.DispensedBy is not null).Select(x => x.DispensedBy!.Value))
            .Distinct()
            .ToList();

        // Upstream users nothing refers to get no account (they would only clutter the staff list).
        if (up.Users is { } all)
        {
            var unreferenced = all.Count(x => !ids.Contains(x.Id));
            if (unreferenced > 0)
            {
                report.Note($"{unreferenced} upstream user(s) are not referenced by any imported record: no staff account made for them");
            }

            foreach (var (column, count) in new[]
            {
                ("team", all.Count(x => !string.IsNullOrWhiteSpace(x.Team))),
                ("year", all.Count(x => !string.IsNullOrWhiteSpace(x.Year))),
                ("role", all.Count(x => !string.IsNullOrWhiteSpace(x.Role))),
                ("remarks", all.Count(x => !string.IsNullOrWhiteSpace(x.Remarks))),
                ("auth_user_id", all.Count(x => x.HasAuthAccount)),
            })
            {
                if (count > 0)
                {
                    report.Note($"users.{column}: {count} upstream user(s) have a value; SaBai's staff accounts have no counterpart, so it is not imported");
                }
            }
        }

        // Accounts already here, by normalized user name (one query for all of them).
        Dictionary<string, Guid> accounts;
        await using (var scope = services.CreateAsyncScope())
        {
            var wanted = ids.Select(x => $"upstream-{x:N}".ToUpperInvariant()).ToArray();
            accounts = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking()
                .Where(u => wanted.Contains(u.NormalizedUserName))
                .Select(u => new { u.NormalizedUserName, u.Id })
                .ToDictionaryAsync(u => u.NormalizedUserName!, u => u.Id, ct);
        }

        await StageAsync("staff users", ids, x => x.ToString(), Ids.User, (db, x) =>
        {
            // An account with this user name may already exist (renamed by an admin, or made by an
            // earlier version of this tool): use it as it is.
            var userName = $"upstream-{x:N}";
            if (accounts.TryGetValue(userName.ToUpperInvariant(), out var existing))
            {
                _users[x] = existing;
                return Task.FromResult(Outcome.Skipped);
            }

            _users[x] = Ids.User(x);
            db.Users.Add(ImportActor.Placeholder(Ids.User(x), userName, names.GetValueOrDefault(x) ?? PlaceholderName(x)));
            return Task.FromResult(Outcome.Created);
        }, ct);
    }

    /// <summary>
    /// SaBai keeps one dental consult per visit; upstream's <c>dental.visit_id</c> is neither
    /// required nor unique. Per visit the latest row (by <c>created_at</c>, then id) is imported
    /// and the others are skipped and noted. The mouth photo and attachments are linked by the media
    /// phase, once the files exist.
    /// </summary>
    private async Task DentalAsync(
        IReadOnlyList<UpDental> rows, IReadOnlyList<UpReferral> referrals, IReadOnlyDictionary<int, DateTimeOffset> visitDates, CancellationToken ct)
    {
        var superseded = rows.Where(x => x.VisitId is not null)
            .GroupBy(x => x.VisitId!.Value)
            .SelectMany(g => g.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).Skip(1)
                .Select(x => (Row: x, Kept: g.OrderByDescending(y => y.CreatedAt).ThenByDescending(y => y.Id).First().Id)))
            .ToDictionary(x => x.Row.Id, x => x.Kept);
        foreach (var row in rows.Where(x => x.VisitId is not null))
        {
            _dental[row.Id] = row;
            if (!superseded.ContainsKey(row.Id))
            {
                _keptDentalOfVisit[row.VisitId!.Value] = row.Id;
            }
        }

        // Dental consults that upstream's referrals table has referrals for: those are the dental referrals,
        // so the referral columns of the dental row do not make another one.
        var referredInTable = referrals.Where(x => x.ConsultId is null).Select(DentalOf).OfType<int>().ToHashSet();

        foreach (var (id, kept) in superseded.OrderBy(x => x.Key))
        {
            report.Note($"dental {id} not imported: its visit also has dental {kept}, which is later (SaBai keeps one per visit)");
        }

        await StageAsync("dental", rows, x => x.Id.ToString(), x => Ids.Dental(x.Id), (AppDbContext db, UpDental x, DentalConsult? consult) =>
        {
            if (x.VisitId is not { } visitId)
            {
                throw new MappingException("it has no visit");
            }

            Require(Ids.Visit(visitId), "visit", visitId);
            if (superseded.ContainsKey(x.Id))
            {
                return Outcome.Skipped;
            }

            var isNew = consult is null;
            consult ??= new DentalConsult { Id = Ids.Dental(x.Id) };
            UpstreamMapper.Apply(x, consult, visitDates.TryGetValue(visitId, out var date) ? date : (DateTimeOffset?)null);
            return Track(db, consult, isNew);
        }, ct);

        // The referral columns of each dental row that records one become a Dental-kind referral, with an id
        // derived from the dental id so a re-run updates it. Superseded rows are not imported, so neither are theirs.
        var referralRows = rows.Where(x => !superseded.ContainsKey(x.Id) && x.VisitId is not null && UpstreamMapper.HasDentalReferral(x)).ToList();
        var inTable = referralRows.Where(x => referredInTable.Contains(x.Id)).Select(x => x.Id).ToList();
        if (inTable.Count > 0)
        {
            referralRows = [.. referralRows.Where(x => !referredInTable.Contains(x.Id))];
            report.Note(
                $"{inTable.Count} dental record(s) have referral columns and referrals in upstream's referrals table "
                    + $"(dental {string.Join(", ", inTable)}): the referrals table's are imported, and the columns' priority and "
                    + "recommended facility go on the first of them");
        }

        await StageAsync("dental referrals", referralRows, x => x.Id.ToString(), x => Ids.DentalReferral(x.Id), (AppDbContext db, UpDental x, Referral? referral) =>
        {
            Require(Ids.Dental(x.Id), "dental consult", x.Id);
            var isNew = referral is null;
            referral ??= new Referral { Id = Ids.DentalReferral(x.Id), ReferredFor = "" };
            UpstreamMapper.ApplyDentalReferral(x, referral, visitDates.TryGetValue(x.VisitId!.Value, out var date) ? date : null);
            return Track(db, referral, isNew);
        }, ct);

        var images = rows.Count(x => !string.IsNullOrWhiteSpace(x.Image));
        if (images > 0)
        {
            report.Note(
                $"{images} dental row(s) have dental.image text; it is not imported (the legacy column holds no file: "
                    + "SaBai's image is a file link, filled from dental.mouth_photo_file_id by the media phase)"
            );
        }
    }

    /// <summary>
    /// The imported dental row a referral without a consult belongs to: the row it names (or, when that row
    /// was superseded, the one SaBai kept for its visit), else the one kept for the visit it names. Null when
    /// there is none.
    /// </summary>
    private int? DentalOf(UpReferral referral)
    {
        if (referral.DentalId is { } dentalId)
        {
            return _dental.TryGetValue(dentalId, out var row) && _keptDentalOfVisit.TryGetValue(row.VisitId!.Value, out var kept) ? kept : null;
        }

        return referral.VisitId is { } visitId && _keptDentalOfVisit.TryGetValue(visitId, out var ofVisit) ? ofVisit : null;
    }

    /// <summary>The staff account standing in for an upstream user (null for no user).</summary>
    private Guid? Member(Guid? upstreamUser) =>
        upstreamUser is null ? null
        : _users.TryGetValue(upstreamUser.Value, out var staff) ? staff
        : throw new MappingException($"its member {upstreamUser} has no staff account");

    /// <summary>
    /// Bus runs keep their date, past or not: only the API refuses past dates, the import copies
    /// history. A run is unique by date and time here; when one already exists at an upstream run's
    /// slot (made by hand), upstream referrals are linked to it and it is left unchanged.
    /// </summary>
    private async Task RunsAsync(IReadOnlyList<UpReferralRun> rows, CancellationToken ct)
    {
        Dictionary<(DateOnly, TimeOnly), Guid> bySlot;
        await using (var scope = services.CreateAsyncScope())
        {
            bySlot = (await scope.ServiceProvider.GetRequiredService<AppDbContext>().ReferralRuns.AsNoTracking()
                .Select(r => new { r.Date, r.Time, r.Id }).ToListAsync(ct))
                .ToDictionary(r => (r.Date, r.Time), r => r.Id);
        }

        await StageAsync("referral runs", rows, x => x.Id.ToString(), x => Ids.ReferralRun(x.Id), (AppDbContext db, UpReferralRun x, ReferralRun? run) =>
        {
            var id = Ids.ReferralRun(x.Id);
            var isNew = run is null;
            run ??= new ReferralRun { Id = id };
            UpstreamMapper.Apply(x, run);
            if (isNew && bySlot.TryGetValue((run.Date, run.Time), out var existing) && existing != id)
            {
                _runs[x.Id] = existing;
                _present.Add(existing);
                report.Note($"referral run {x.Date} {x.Time} (upstream {x.Id}) already existed; linked to it and left unchanged");
                return Outcome.Skipped;
            }

            _runs[x.Id] = id;
            bySlot.TryAdd((run.Date, run.Time), id);
            return Track(db, run, isNew);
        }, ct);
    }

    private static string PlaceholderName(Guid upstreamUserId) => $"Upstream user {upstreamUserId.ToString("N")[..8]}";

    /// <summary>
    /// Village codes are unique here. When a village with the same code already exists (made
    /// by hand before the import), upstream rows are linked to it and it is left unchanged.
    /// </summary>
    private async Task VillagesAsync(IReadOnlyList<UpVillageCode> rows, CancellationToken ct)
    {
        // Villages already here, by code (one query for all of them).
        Dictionary<string, Guid> byCode;
        await using (var scope = services.CreateAsyncScope())
        {
            byCode = await scope.ServiceProvider.GetRequiredService<AppDbContext>().VillageCodes.AsNoTracking()
                .ToDictionaryAsync(v => v.Code, v => v.Id, ct);
        }

        await StageAsync("village codes", rows, x => x.Id.ToString(), x => Ids.VillageCode(x.Id), (AppDbContext db, UpVillageCode x, VillageCode? village) =>
        {
            var id = Ids.VillageCode(x.Id);
            if (village is null)
            {
                if (byCode.TryGetValue(x.Code, out var existing) && existing != id)
                {
                    _villages[x.Id] = existing;
                    _present.Add(id);
                    report.Note($"village code {x.Code} (upstream {x.Id}) already existed; linked to it and left unchanged");
                    return Outcome.Skipped;
                }
            }

            _villages[x.Id] = id;
            var isNew = village is null;
            village ??= new VillageCode { Id = id, Code = "", Name = "", ColorHex = "" };
            UpstreamMapper.Apply(x, village);
            byCode.TryAdd(village.Code, id); // a later upstream row with the same code links to this one
            return Track(db, village, isNew);
        }, ct);
    }

    /// <summary>
    /// Patients keep their upstream id as <see cref="Patient.Number"/> (upstream shows
    /// <c>villageCode + id</c> on cards and screens, and SaBai shows <c>villageCode + Number</c>),
    /// unless another patient here already has that number: then Postgres assigns a new one and
    /// it is reported. Afterwards the number sequence is moved past the highest number so
    /// patients registered through the API never collide with imported ones.
    /// </summary>
    private async Task PatientsAsync(IReadOnlyList<UpPatient> rows, IReadOnlyList<UpVisit> visits, CancellationToken ct)
    {
        var byPatient = visits.GroupBy(x => x.PatientId).ToDictionary(g => g.Key, g => g.OrderBy(v => v.Date).ToList());
        var renumber = new List<UpPatient>();

        // Numbers already in use here, read once: the rows this stage adds keep their upstream id,
        // which is unique upstream, so they cannot collide with each other.
        HashSet<int> taken;
        await using (var scope = services.CreateAsyncScope())
        {
            var numbers = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Patients.Select(p => p.Number).ToListAsync(ct);
            taken = [.. numbers];
        }

        Outcome Apply(AppDbContext db, UpPatient x, Patient? patient, bool keepNumber)
        {
            var patientVisits = byPatient.GetValueOrDefault(x.Id) ?? [];
            Guid? village = null;
            if (patientVisits.Count > 0)
            {
                // The latest visit's village, as upstream shows it next to the patient id.
                village = _villages.TryGetValue(patientVisits[^1].VillageCodeId, out var v)
                    ? v
                    : throw new MappingException($"village code {patientVisits[^1].VillageCodeId} was not imported");
            }

            var id = Ids.Patient(x.Id);
            var isNew = patient is null;
            if (patient is null)
            {
                patient = new Patient { Id = id, Name = "", DrugAllergy = "" };
                if (keepNumber)
                {
                    if (taken.Contains(x.Id))
                    {
                        renumber.Add(x);
                        return Outcome.Skipped; // handled in the second pass
                    }

                    patient.Number = x.Id;
                }
            }

            var createdAt = patientVisits.Count > 0 ? patientVisits[0].Date : patient.CreatedAt == default ? _now : patient.CreatedAt;
            UpstreamMapper.Apply(x, patient, village, createdAt);
            return Track(db, patient, isNew);
        }

        await StageAsync("patients", rows, x => x.Id.ToString(), x => Ids.Patient(x.Id), (AppDbContext db, UpPatient x, Patient? patient) => Apply(db, x, patient, true), ct,
            skipWhen: x => renumber.Contains(x));

        if (!dryRun && rows.Count > 0)
        {
            log("  moving the patient number sequence past the imported numbers");
            await AdvancePatientNumberSequenceAsync(ct);
        }

        if (renumber.Count > 0)
        {
            await StageAsync("patients", renumber, x => x.Id.ToString(), x => Ids.Patient(x.Id), (AppDbContext db, UpPatient x, Patient? patient) => Apply(db, x, patient, false), ct,
                countFetched: false);
            if (!dryRun)
            {
                await using var scope = services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var renumbered = renumber.Select(x => Ids.Patient(x.Id)).ToArray();
                var numbers = await db.Patients.Where(p => renumbered.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Number, ct);
                foreach (var x in renumber)
                {
                    if (numbers.TryGetValue(Ids.Patient(x.Id), out var number))
                    {
                        report.Note($"upstream patient {x.Id}: number {x.Id} was already taken here, imported as number {number}");
                    }
                }
            }
            else
            {
                report.Note($"{renumber.Count} patient(s) would get a new number because theirs is already taken here");
            }
        }
    }

    /// <summary>
    /// The one SQL statement the import runs itself: EF Core has no API for moving an identity
    /// sequence. It is a constant (no interpolation, no input) and only ever moves the sequence
    /// forward, to the highest patient number.
    /// </summary>
    private async Task AdvancePatientNumberSequenceAsync(CancellationToken ct)
    {
        const string sql =
            """
            SELECT setval(x.seq, x.max_number)
            FROM (
                SELECT pg_get_serial_sequence('"Patients"', 'Number')::regclass AS seq,
                       (SELECT MAX("Number") FROM "Patients") AS max_number
            ) AS x
            WHERE x.max_number > COALESCE(pg_sequence_last_value(x.seq), 0)
            """;
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.ExecuteSqlRawAsync(sql, ct);
    }

    /// <summary>
    /// Stock batches go through the domain's own methods: new batches through
    /// <see cref="MedicationStock.Create"/>, changes through <see cref="MedicationStock.AdjustQuantity"/>
    /// and <see cref="MedicationStock.ChangeStatus"/> (which refuse to break a reservation), with
    /// the same <see cref="StockChangeLog"/> rows the API writes.
    /// </summary>
    private Outcome ApplyStock(AppDbContext db, UpStock x, MedicationStock? stock)
    {
        Require(Ids.Brand(x.MedicationBrandId), "brand", x.MedicationBrandId);
        // A row held by an order that is imported is not "reserved for an order we lost": the order
        // reserves (or dispenses) it in the orders stage.
        var role = _plan.ReservedStock.Contains(x.Id) ? UpstreamMapper.StockOrderRole.ReservedForImportedOrder
            : _plan.DispensedStock.ContainsKey(x.Id) ? UpstreamMapper.StockOrderRole.DispensedForImportedOrder
            : UpstreamMapper.StockOrderRole.None;
        var (status, remarks, skip) = UpstreamMapper.MapStock(x, role);
        var id = Ids.Stock(x.Id);
        if (skip is not null)
        {
            report.Note($"stock {x.Id} not imported: {skip}{(stock is null ? "" : " (the batch imported earlier was left as it is)")}");
            return Outcome.Skipped;
        }

        // Only the database source returns rows with quantity 0 (the tRPC list leaves them out):
        // a batch imported earlier is brought down to 0, an empty one is not created.
        if (x.Quantity == 0 && stock is null)
        {
            Interlocked.Increment(ref _emptyStock);
            return Outcome.Skipped;
        }

        var location = x.Location.Trim();
        remarks = string.IsNullOrWhiteSpace(remarks) ? null : remarks.Trim();
        if (stock is null)
        {
            stock = MedicationStock.Create(id, Ids.Brand(x.MedicationBrandId), x.Quantity, x.Expiry, location, status, remarks);
            db.MedicationStocks.Add(stock);
            // A batch an approved order dispenses is logged as created when the order's units were set
            // aside, so its dispensing row (written by the orders stage) is newer than its creation.
            db.StockChanges.AddRange(StockChangeLog.ForCreate(stock, _importUser,
                _plan.DispensedStock.TryGetValue(x.Id, out var createdAt) ? createdAt : _now));
            return Outcome.Created;
        }

        var before = StockChangeLog.Snapshot.Of(stock);
        stock.MedicationBrandId = Ids.Brand(x.MedicationBrandId);
        stock.Expiry = x.Expiry;
        stock.Location = location;
        stock.Remarks = remarks;
        // What an imported order holds or handed out is the order's to change from here on: SaBai
        // may have dispensed or cancelled it since (which moved this batch's quantity and reservation),
        // so a re-run must not put the units back or reserve them again.
        if (role == UpstreamMapper.StockOrderRole.None)
        {
            if (x.Quantity != stock.Quantity)
            {
                stock.AdjustQuantity(x.Quantity - stock.Quantity);
            }

            stock.ChangeStatus(status);
        }

        db.StockChanges.AddRange(StockChangeLog.ForUpdate(before, stock, _importUser, _now));
        return Track(db, stock, isNew: false);
    }

    /// <summary>
    /// Says what the orders become (summary, judgment calls, orders that cannot be imported, each
    /// with its upstream id) and returns the status of those already in SaBai.
    /// </summary>
    private async Task<Dictionary<Guid, OrderStatus>> ReportOrderPlanAsync(UpstreamSnapshot up, CancellationToken ct)
    {
        if (up.Orders is null)
        {
            return [];
        }

        report.Fetched("orders", _plan.Total);
        foreach (var (key, reason) in _plan.Failures)
        {
            report.Fail("orders", key, reason);
            log($"    orders {key} failed: {reason}");
        }

        if (_plan.Total > 0)
        {
            var byStatus = _plan.Orders.GroupBy(x => x.Status).ToDictionary(g => g.Key, g => g.ToList());
            var pending = byStatus.GetValueOrDefault(OrderStatus.Pending) ?? [];
            var dispensed = byStatus.GetValueOrDefault(OrderStatus.Dispensed) ?? [];
            var cancelled = byStatus.GetValueOrDefault(OrderStatus.Cancelled) ?? [];
            report.Note(
                $"orders: {pending.Count} pending ({pending.Sum(x => (long)x.Quantity)} unit(s) reserved on {pending.SelectMany(x => x.Allocations).Select(x => x.StockId).Distinct().Count()} batch(es)), "
                    + $"{dispensed.Count} approved (imported as dispensed), {cancelled.Count} cancelled, {_plan.Failures.Count} not imported (see the failures)"
            );
            var estimated = _plan.Orders.Count(x => x.CreatedAtIsFallback);
            if (estimated > 0)
            {
                report.Note(
                    $"{estimated} order(s): upstream's orders table has no timestamp and no logged reservation was found (cancelled orders never have one: their rows went back on the shelf); "
                        + "CreatedAt is the date of the order's consult"
                );
            }

            var undated = dispensed.Count(x => x.DispensedAt is null);
            if (undated > 0)
            {
                report.Note(
                    $"{undated} approved order(s) have no logged dispensing (no stock_changes row moved their stock to dispensed, or this source cannot read it): "
                        + "imported dispensed without DispensedAt and DispensedBy (the medication history shows their created date)"
                );
            }
        }

        var unbacked = up.Stock.Count(x => x.StockStatus == "reserved" && !_plan.ReservedStock.Contains(x.Id));
        if (unbacked > 0)
        {
            report.Note(
                $"{unbacked} reserved upstream stock row(s) belong to no order that could be imported: imported as active batches with the remark '{UpstreamMapper.ReservedRemark}'"
            );
        }

        if (_plan.Orders.Count == 0)
        {
            return [];
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ids = _plan.Orders.Select(x => Ids.Order(x.Id)).ToArray();
        return await db.Orders.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Status, ct);
    }

    /// <summary>
    /// Orders and their allocations. A new order takes exactly the batches upstream reserved for it
    /// (an order here is for an ingredient, but upstream already chose the rows, so the import does not
    /// run SaBai's own earliest-expiry allocation): pending orders reserve them, approved orders then
    /// dispense through <see cref="OrderLifecycle.Dispense"/> (which writes the order-tagged quantity rows
    /// the medication history reads), cancelled orders reserve nothing. An order already in SaBai only
    /// moves <em>forward</em>: pending here and approved or cancelled upstream is dispensed or cancelled
    /// the way the API does it; anything else (still pending, or already dispensed or cancelled here) is
    /// left exactly as SaBai has it.
    /// </summary>
    private Task OrdersStageAsync(IReadOnlyList<PlannedOrder> rows, CancellationToken ct)
    {
        if (rows.Count == 0)
        {
            return Task.CompletedTask;
        }

        var byId = rows.ToDictionary(x => Ids.Order(x.Id));
        var existing = new Dictionary<Guid, Order>();
        var batches = new Dictionary<Guid, MedicationStock>();
        return StageAsync(
            "orders",
            rows,
            x => x.Id.ToString(),
            x => Ids.Order(x.Id),
            (db, row) => Task.FromResult(ApplyOrder(db, row, existing.GetValueOrDefault(Ids.Order(row.Id)), batches)),
            ct,
            countFetched: false,
            load: async (db, ids) =>
            {
                existing = await db.Orders.Include(x => x.Allocations).Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
                var stockIds = ids.SelectMany(id => byId[id].Allocations.Select(a => Ids.Stock(a.StockId)))
                    .Concat(existing.Values.SelectMany(x => x.Allocations.Select(a => a.StockId)))
                    .Distinct()
                    .ToArray();
                // Tracked next to the orders, so each allocation's Stock is the same instance the lifecycle changes.
                batches = await db.MedicationStocks.Where(x => stockIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
            }
        );
    }

    private Outcome ApplyOrder(AppDbContext db, PlannedOrder planned, Order? order, IReadOnlyDictionary<Guid, MedicationStock> batches)
    {
        var id = Ids.Order(planned.Id);
        if (order is not null)
        {
            return ResolveExistingOrder(db, planned, order);
        }

        Require(Ids.Consult(planned.ConsultId), "consult", planned.ConsultId);
        Require(Ids.Ingredient(planned.IngredientId), "ingredient", planned.IngredientId);
        var created = new Order
        {
            Id = id,
            ConsultId = Ids.Consult(planned.ConsultId),
            MedicationActiveIngredientId = Ids.Ingredient(planned.IngredientId),
            DosageInstructions = planned.DosageInstructions.Trim(),
            Status = planned.Status == OrderStatus.Cancelled ? OrderStatus.Cancelled : OrderStatus.Pending,
            Quantity = planned.Quantity,
            CreatedAt = planned.CreatedAt,
        };
        if (planned.Status == OrderStatus.Cancelled)
        {
            db.Orders.Add(created);
            return Outcome.Created;
        }

        // Check every batch before changing any: a row that fails must leave nothing half reserved.
        var held = new List<(MedicationStock Batch, int Units)>();
        var batchesComeWithTheirStage = false;
        foreach (var allocation in planned.Allocations)
        {
            var stockId = Ids.Stock(allocation.StockId);
            if (!batches.TryGetValue(stockId, out var batch))
            {
                // A dry run wrote no batches: the order is fine if its stock stage row was.
                if (dryRun && _present.Contains(stockId))
                {
                    batchesComeWithTheirStage = true;
                    continue;
                }

                throw new MappingException($"its stock row {allocation.StockId} was not imported (see the stock failures); its units stay plain stock");
            }

            if (batch.StockStatus != StockStatus.Active)
            {
                throw new MappingException($"the batch of its stock row {allocation.StockId} is {batch.StockStatus} here, so units cannot be reserved on it");
            }

            if (allocation.Quantity > batch.AvailableQuantity)
            {
                throw new MappingException(
                    $"the batch of its stock row {allocation.StockId} has {batch.AvailableQuantity} unreserved unit(s) here but the order holds {allocation.Quantity}"
                );
            }

            held.Add((batch, allocation.Quantity));
        }

        if (batchesComeWithTheirStage)
        {
            return Outcome.Created;
        }

        foreach (var (batch, units) in held)
        {
            batch.Reserve(units);
            created.Allocations.Add(new OrderAllocation { OrderId = id, Order = created, StockId = batch.Id, Stock = batch, Quantity = units });
        }

        db.Orders.Add(created);
        if (planned.Status == OrderStatus.Dispensed)
        {
            Dispense(db, planned, created);
        }

        return Outcome.Created;
    }

    /// <summary>
    /// Dispenses the way the API does (stock quantity rows tagged with the order), as the upstream user
    /// who approved it and when, when upstream's log says; otherwise the import account, and the order
    /// carries no dispense time or user rather than an invented one.
    /// </summary>
    private void Dispense(AppDbContext db, PlannedOrder planned, Order order)
    {
        Guid? by = planned.DispensedBy is { } user && _users.TryGetValue(user, out var staff) ? staff : null;
        OrderLifecycle.Dispense(db, order, by ?? _importUser, planned.DispensedAt ?? planned.CreatedAt);
        order.DispensedAt = planned.DispensedAt;
        order.DispensedById = by;
    }

    private Outcome ResolveExistingOrder(AppDbContext db, PlannedOrder planned, Order order)
    {
        if (order.Status != OrderStatus.Pending)
        {
            // SaBai moved on (or agrees with upstream). Whatever upstream says, SaBai's state stays.
            if (planned.Status != OrderStatus.Pending && planned.Status != order.Status)
            {
                report.Note(
                    $"order {planned.Id}: {OrderLifecycle.OrderStatusName(planned.Status)} upstream but {OrderLifecycle.OrderStatusName(order.Status)} here; left as it is in SaBai"
                );
            }

            return Outcome.Skipped;
        }

        switch (planned.Status)
        {
            case OrderStatus.Cancelled:
                OrderLifecycle.Cancel(db, order);
                return Outcome.Updated;
            case OrderStatus.Dispensed:
                var sameAllocations = order.Allocations.OrderBy(x => x.StockId).Select(x => (x.StockId, x.Quantity))
                    .SequenceEqual(planned.Allocations.Select(x => (StockId: Ids.Stock(x.StockId), x.Quantity)).OrderBy(x => x.StockId));
                if (!sameAllocations || order.Allocations.Any(x => x.Stock.ReservedQuantity < x.Quantity))
                {
                    report.Note(
                        $"order {planned.Id}: approved upstream, but its allocations were changed in SaBai after the import; left pending here (dispense it in SaBai)"
                    );
                    return Outcome.Skipped;
                }

                Dispense(db, planned, order);
                return Outcome.Updated;
            default:
                return Outcome.Skipped;
        }
    }

    /// <summary>
    /// After the orders: every imported batch must satisfy <c>0 &lt;= reserved &lt;= quantity</c> and
    /// reserve exactly what the pending orders allocate on it, and every imported order's allocations
    /// must add up to its quantity (none for a cancelled one). The API's own writes keep this true; this
    /// proves the import did too. Anything that does not reconcile is noted.
    /// </summary>
    private async Task VerifyOrdersAsync(UpstreamSnapshot up, CancellationToken ct)
    {
        if (up.Orders is null && up.Stock.Count == 0)
        {
            return;
        }

        if (dryRun)
        {
            report.Note("order reconciliation: not checked in a dry run (nothing was written)");
            return;
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var upstreamStock = up.Stock.ToDictionary(x => Ids.Stock(x.Id), x => x.Id);
        var stockIds = upstreamStock.Keys.ToArray();
        var batches = await db.MedicationStocks.AsNoTracking().Where(x => stockIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Quantity, x.ReservedQuantity }).ToListAsync(ct);
        var held = await db.OrderAllocations.AsNoTracking().Where(x => stockIds.Contains(x.StockId) && x.Order.Status == OrderStatus.Pending)
            .GroupBy(x => x.StockId).Select(g => new { StockId = g.Key, Units = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.StockId, x => x.Units, ct);

        var problems = new List<string>();
        foreach (var batch in batches)
        {
            var allocated = held.GetValueOrDefault(batch.Id);
            if (batch.Quantity < 0 || batch.ReservedQuantity < 0 || batch.ReservedQuantity > batch.Quantity)
            {
                problems.Add($"batch of upstream stock {upstreamStock[batch.Id]} ({batch.Id}): reserved {batch.ReservedQuantity} is outside 0..quantity {batch.Quantity}");
            }
            else if (batch.ReservedQuantity != allocated)
            {
                problems.Add($"batch of upstream stock {upstreamStock[batch.Id]} ({batch.Id}): {batch.ReservedQuantity} reserved but pending orders allocate {allocated}");
            }
        }

        var orderIds = _plan.Orders.ToDictionary(x => Ids.Order(x.Id), x => x.Id);
        var ids = orderIds.Keys.ToArray();
        var orders = await db.Orders.AsNoTracking().Where(x => ids.Contains(x.Id))
            .Select(x => new { x.Id, x.Status, x.Quantity, Units = x.Allocations.Sum(a => (int?)a.Quantity) ?? 0, Count = x.Allocations.Count() })
            .ToListAsync(ct);
        foreach (var order in orders)
        {
            if (order.Status == OrderStatus.Cancelled ? order.Count != 0 : order.Units != order.Quantity)
            {
                problems.Add(
                    $"order {orderIds[order.Id]} ({order.Id}, {OrderLifecycle.OrderStatusName(order.Status)}): quantity {order.Quantity}, allocations add up to {order.Units} in {order.Count} row(s)"
                );
            }
        }

        foreach (var problem in problems)
        {
            report.Note($"RECONCILIATION PROBLEM, {problem}");
        }

        report.Note(
            problems.Count == 0
                ? $"order reconciliation: {batches.Count} imported batch(es) and {orders.Count} imported order(s) checked; reserved never exceeds quantity, "
                    + "reservations equal what pending orders allocate, allocations add up to each order's quantity"
                : $"order reconciliation: {problems.Count} problem(s) in {batches.Count} imported batch(es) and {orders.Count} imported order(s) (listed above)"
        );
    }

    private void Require(Guid id, string what, object upstreamId)
    {
        if (!_present.Contains(id))
        {
            throw new MappingException($"its {what} {upstreamId} was not imported");
        }
    }

    private static Outcome Track<T>(AppDbContext db, T entity, bool isNew)
        where T : class
    {
        if (isNew)
        {
            db.Add(entity);
            return Outcome.Created;
        }

        var entry = db.Entry(entity);
        entry.DetectChanges();
        return entry.State == EntityState.Modified ? Outcome.Updated : Outcome.Skipped;
    }

    /// <summary>
    /// A stage whose rows each map onto one <typeparamref name="TEntity"/> with the row's derived
    /// id as its key. The entities already here are read one chunk at a time (a single query per
    /// chunk, not one per row: against a remote database the round trips are what takes the time)
    /// and handed to <paramref name="apply"/>, null when the row is new.
    /// </summary>
    private Task StageAsync<T, TEntity>(
        string entity,
        IReadOnlyList<T> rows,
        Func<T, string> key,
        Func<T, Guid> id,
        Func<AppDbContext, T, TEntity?, Outcome> apply,
        CancellationToken ct,
        bool countFetched = true,
        Func<T, bool>? skipWhen = null
    )
        where TEntity : class
    {
        // What the last load found, by key: looked up per row without touching the database.
        var existing = new Dictionary<Guid, TEntity>();
        return StageAsync(
            entity,
            rows,
            key,
            id,
            (db, row) => Task.FromResult(apply(db, row, existing.GetValueOrDefault(id(row)))),
            ct,
            countFetched,
            skipWhen,
            load: async (db, ids) =>
            {
                var keyName = db.Model.FindEntityType(typeof(TEntity))!.FindPrimaryKey()!.Properties.Single().Name;
                var found = await db.Set<TEntity>().Where(e => ids.Contains(EF.Property<Guid>(e, keyName))).ToListAsync(ct);
                existing = found.ToDictionary(e => db.Entry(e).Property<Guid>(keyName).CurrentValue);
            }
        );
    }

    /// <summary>
    /// Maps and saves rows in chunks, logging progress as it goes. When a chunk fails to save, it
    /// is retried in halves so only the offending rows are reported. In a dry run
    /// nothing is saved. <paramref name="load"/> tracks what <paramref name="apply"/> will look
    /// up for the given row ids, before a chunk and again before each retry.
    /// </summary>
    private async Task StageAsync<T>(
        string entity,
        IReadOnlyList<T> rows,
        Func<T, string> key,
        Func<T, Guid> id,
        Func<AppDbContext, T, Task<Outcome>> apply,
        CancellationToken ct,
        bool countFetched = true,
        Func<T, bool>? skipWhen = null,
        Func<AppDbContext, Guid[], Task>? load = null
    )
    {
        if (countFetched)
        {
            report.Fetched(entity, rows.Count);
        }

        log($"  {entity}: {rows.Count}");
        if (rows.Count == 0)
        {
            return;
        }

        var progress = new StageProgress(entity, rows.Count, log);
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        foreach (var chunk in rows.Chunk(ChunkSize))
        {
            ct.ThrowIfCancellationRequested();
            if (load is not null)
            {
                await load(db, [.. chunk.Select(id)]);
            }

            var staged = new List<(T Row, Outcome Outcome)>();
            foreach (var row in chunk)
            {
                try
                {
                    var outcome = await apply(db, row);
                    if (skipWhen?.Invoke(row) != true)
                    {
                        staged.Add((row, outcome));
                    }
                }
                catch (Exception ex) when (IsRowError(ex))
                {
                    Failed(row, ex);
                }
            }

            if (dryRun)
            {
                Commit(entity, staged, id, progress);
                db.ChangeTracker.Clear();
                progress.ChunkDone(chunk.Length);
                continue;
            }

            try
            {
                await db.SaveChangesAsync(ct);
                Commit(entity, staged, id, progress);
            }
            catch (DbUpdateException ex)
            {
                log($"    {entity}: {staged.Count} rows did not save ({Describe(ex)}); narrowing down which");
                var mapped = staged.Select(x => x.Row).ToList();
                await RetryAsync(mapped[..(mapped.Count / 2)]);
                await RetryAsync(mapped[(mapped.Count / 2)..]);
            }

            db.ChangeTracker.Clear();
            progress.ChunkDone(chunk.Length);
        }

        progress.Done();

        // A save that fails is retried in halves on a clean tracker until the offending rows are
        // on their own: a bad row costs a few saves, not one save per row of its chunk.
        async Task RetryAsync(List<T> retry)
        {
            if (retry.Count == 0)
            {
                return;
            }

            ct.ThrowIfCancellationRequested();
            db.ChangeTracker.Clear();
            var applied = new List<(T Row, Outcome Outcome)>();
            try
            {
                if (load is not null)
                {
                    await load(db, [.. retry.Select(id)]);
                }

                foreach (var row in retry)
                {
                    try
                    {
                        applied.Add((row, await apply(db, row)));
                    }
                    catch (Exception ex) when (IsRowError(ex))
                    {
                        Failed(row, ex);
                    }
                }

                await db.SaveChangesAsync(ct);
                Commit(entity, applied, id, progress);
            }
            catch (DbUpdateException ex) when (applied.Count == 1)
            {
                Failed(applied[0].Row, ex);
            }
            catch (DbUpdateException)
            {
                var again = applied.Select(x => x.Row).ToList();
                await RetryAsync(again[..(again.Count / 2)]);
                await RetryAsync(again[(again.Count / 2)..]);
            }
            finally
            {
                db.ChangeTracker.Clear();
            }
        }

        void Failed(T row, Exception ex)
        {
            report.Fail(entity, key(row), Describe(ex));
            progress.Count(Outcome.Failed);
            log($"    {entity} {key(row)} failed: {Describe(ex)}");
        }
    }

    private void Commit<T>(string entity, IEnumerable<(T Row, Outcome Outcome)> staged, Func<T, Guid> id, StageProgress progress)
    {
        foreach (var (row, outcome) in staged)
        {
            report.Record(entity, outcome);
            progress.Count(outcome);
            _present.Add(id(row));
        }
    }

    /// <summary>
    /// Progress lines for one stage: rows done so far, at most one line every few seconds, then
    /// what the stage did and how long it took (only when it took long enough to notice).
    /// </summary>
    private sealed class StageProgress(string entity, int total, Action<string> log)
    {
        private static readonly TimeSpan Interval = TimeSpan.FromSeconds(3);
        private readonly System.Diagnostics.Stopwatch _clock = System.Diagnostics.Stopwatch.StartNew();
        private TimeSpan _lastLine;
        private int _done, _created, _updated, _skipped, _failed;

        public void Count(Outcome outcome) =>
            _ = outcome switch
            {
                Outcome.Created => _created++,
                Outcome.Updated => _updated++,
                Outcome.Skipped => _skipped++,
                _ => _failed++,
            };

        public void ChunkDone(int rows)
        {
            _done += rows;
            if (_done < total && _clock.Elapsed - _lastLine >= Interval)
            {
                _lastLine = _clock.Elapsed;
                var perSecond = _done / Math.Max(_clock.Elapsed.TotalSeconds, 0.001);
                var left = TimeSpan.FromSeconds((total - _done) / Math.Max(perSecond, 0.001));
                log($"    {entity}: {_done}/{total} after {Format(_clock.Elapsed)}, about {Format(left)} left");
            }
        }

        public void Done() =>
            log($"    {entity}: {_created} created, {_updated} updated, {_skipped} skipped, {_failed} failed in {Format(_clock.Elapsed)}");

        private static string Format(TimeSpan time) =>
            time.TotalMinutes >= 1 ? $"{(int)time.TotalMinutes}m {time.Seconds:00}s" : $"{time.TotalSeconds:0.0}s";
    }

    private static bool IsRowError(Exception ex) =>
        ex is MappingException or ConflictException or BadRequestException or InvalidOperationException;

    private static string Describe(Exception ex) =>
        ex switch
        {
            DbUpdateException { InnerException: { } inner } => inner.Message,
            _ => ex.Message,
        };
}
