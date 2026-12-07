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
    private Guid _importUser;
    private readonly DateTimeOffset _now = DateTimeOffset.UtcNow;
    private int _emptyStock;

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
        var referralsByConsult = up.Referrals.ToLookup(x => x.ConsultId);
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
            await DentalAsync(dental, visitDates, ct);
        }

        await StageAsync("referral partners", up.ReferralPartners, x => x.Id.ToString(), x => Ids.ReferralPartner(x.Id), (AppDbContext db, UpReferralPartner x, ReferralPartner? partner) =>
        {
            var isNew = partner is null;
            partner ??= new ReferralPartner { Id = Ids.ReferralPartner(x.Id), Name = "" };
            UpstreamMapper.Apply(x, partner);
            return Track(db, partner, isNew);
        }, ct);

        await RunsAsync(up.ReferralRuns, ct);

        var missingPartner = new HashSet<int>();
        var missingRun = new HashSet<int>();
        await StageAsync("referrals", up.Referrals, x => x.Id.ToString(), x => Ids.Referral(x.Id), (AppDbContext db, UpReferral x, Referral? referral) =>
        {
            Require(Ids.Consult(x.ConsultId), "consult", x.ConsultId);
            var isNew = referral is null;
            referral ??= new Referral { Id = Ids.Referral(x.Id), ReferredFor = "" };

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
                partner, run, Member(x.MemberInChargeId), Member(x.MemberOnRunId), Member(x.MemberWhoPaidId)));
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

        await StageAsync("stock", up.Stock, x => x.Id.ToString(), x => Ids.Stock(x.Id), (AppDbContext db, UpStock x, MedicationStock? stock) => ApplyStock(db, x, stock), ct);
        if (_emptyStock > 0)
        {
            report.Note($"{_emptyStock} upstream stock row(s) with quantity 0 (parents of split batches) not imported");
        }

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
    private async Task DentalAsync(IReadOnlyList<UpDental> rows, IReadOnlyDictionary<int, DateTimeOffset> visitDates, CancellationToken ct)
    {
        var superseded = rows.Where(x => x.VisitId is not null)
            .GroupBy(x => x.VisitId!.Value)
            .SelectMany(g => g.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).Skip(1)
                .Select(x => (Row: x, Kept: g.OrderByDescending(y => y.CreatedAt).ThenByDescending(y => y.Id).First().Id)))
            .ToDictionary(x => x.Row.Id, x => x.Kept);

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

        var images = rows.Count(x => !string.IsNullOrWhiteSpace(x.Image));
        if (images > 0)
        {
            report.Note(
                $"{images} dental row(s) have dental.image text; it is not imported (the legacy column holds no file: "
                    + "SaBai's image is a file link, filled from dental.mouth_photo_file_id by the media phase)"
            );
        }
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
        var (status, remarks, skip) = UpstreamMapper.MapStock(x);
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
            db.StockChanges.AddRange(StockChangeLog.ForCreate(stock, _importUser, _now));
            return Outcome.Created;
        }

        var before = StockChangeLog.Snapshot.Of(stock);
        stock.MedicationBrandId = Ids.Brand(x.MedicationBrandId);
        stock.Expiry = x.Expiry;
        stock.Location = location;
        stock.Remarks = remarks;
        if (x.Quantity != stock.Quantity)
        {
            stock.AdjustQuantity(x.Quantity - stock.Quantity);
        }

        stock.ChangeStatus(status);
        db.StockChanges.AddRange(StockChangeLog.ForUpdate(before, stock, _importUser, _now));
        return Track(db, stock, isNew: false);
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
