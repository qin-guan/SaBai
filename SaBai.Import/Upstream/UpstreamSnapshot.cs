using P = SaBai.Import.Upstream.UpstreamClient.Procedures;

namespace SaBai.Import.Upstream;

/// <summary>Everything the data phase reads from upstream, fetched in dependency order.</summary>
public sealed class UpstreamSnapshot
{
    public required IReadOnlyList<UpVillageCode> VillageCodes { get; init; }
    public required IReadOnlyList<UpPatient> Patients { get; init; }
    public required IReadOnlyList<UpVisit> Visits { get; init; }
    public required IReadOnlyList<UpVitals> Vitals { get; init; }
    public required IReadOnlyList<UpPuberty> Puberty { get; init; }
    public required IReadOnlyList<UpEyesight> Eyesight { get; init; }
    public required IReadOnlyList<UpConsult> Consults { get; init; }
    public required IReadOnlyList<UpReferral> Referrals { get; init; }
    public required IReadOnlyList<UpReferralPartner> ReferralPartners { get; init; }
    public required IReadOnlyList<UpIngredient> Ingredients { get; init; }
    public required IReadOnlyList<UpBrand> Brands { get; init; }
    public required IReadOnlyList<UpStock> Stock { get; init; }
    public required IReadOnlyList<UpBroadcast> Broadcasts { get; init; }

    // Only the database source can read these; null means "not available from this source", and
    // the data phase then leaves those stages out.

    /// <summary>Upstream <c>users</c> (names for the placeholder staff accounts).</summary>
    public IReadOnlyList<UpUser>? Users { get; init; }

    public IReadOnlyList<UpChildVitals>? ChildVitals { get; init; }

    public IReadOnlyList<UpDental>? Dental { get; init; }

    /// <summary>Files attached to dental consultations (null: this source could not read them).</summary>
    public IReadOnlyList<UpDentalAttachment>? DentalAttachments { get; init; }

    /// <summary>
    /// Upstream orders (every status from the database source; only PENDING ones from the tRPC
    /// source). Null: this source could not read orders at all (an upstream without the route).
    /// </summary>
    public IReadOnlyList<UpOrder>? Orders { get; init; }

    /// <summary>The stock rows reserved for <see cref="Orders"/> (<c>order_items</c>).</summary>
    public IReadOnlyList<UpOrderItem> OrderItems { get; init; } = [];

    /// <summary>
    /// When and by whom stock rows were reserved and dispensed (database source only; empty from the
    /// tRPC source). Gives the orders their created and dispensed times.
    /// </summary>
    public IReadOnlyList<UpStockStatusChange> StockStatusChanges { get; init; } = [];

    /// <summary>Upstream <c>referral_runs</c> (bus runs). Empty when upstream has none or no such route.</summary>
    public IReadOnlyList<UpReferralRun> ReferralRuns { get; init; } = [];

    /// <summary>
    /// Lines for the report's notes: what this source cannot provide, and how many rows hold data in
    /// columns SaBai has no counterpart for. Set by the source, written by the data phase.
    /// </summary>
    public IReadOnlyList<string> Notes { get; init; } = [];

    /// <summary>The links from dental consultations to files, as the media phase needs them.</summary>
    public UpDentalFileLinks DentalFileLinks() =>
        new(
            [.. (Dental ?? []).Where(x => x.MouthPhotoFileId is not null && x.VisitId is not null)
                .Select(x => new UpDentalMouthPhoto(x.Id, x.VisitId!.Value, x.MouthPhotoFileId!.Value))],
            DentalAttachments ?? []
        );

    /// <summary>What the tRPC source cannot read, said on every run (the database source reads all of it).</summary>
    public static readonly IReadOnlyList<string> TrpcLimitations =
    [
        "tRPC source: upstream has no query for child_vitals (child examination findings), so they are not imported; "
            + "use --upstream-db for child vitals (README, Known gaps)",
        "tRPC source: upstream's only orders query is ordersRouter.listPending, so only PENDING orders (and the stock "
            + "they reserve) are imported. Approved and cancelled orders (the order history), the dispensed stock rows "
            + "they used and stock_changes cannot be read by this source and were skipped; use --upstream-db to import them",
        "tRPC source: stock rows with quantity 0, soft-deleted files and files without a patient are not returned by "
            + "upstream's queries, so they are not imported; use --upstream-db",
        "tRPC source: visits' registration remarks are read from visitsRouter.list (upstream #522); an upstream that "
            + "predates it returns none, so visits are then imported without them (the database source reports a missing column)",
        "tRPC source: users are read through usersRouter.list (id, name, team); users.year, role, remarks and the "
            + "auth link are not returned and have no SaBai counterpart anyway",
    ];

    /// <summary>One note per query route this upstream does not have (older deployments), with what is lost.</summary>
    private static IEnumerable<string> Unavailable(UpstreamClient upstream)
    {
        (string Procedure, string Lost)[] routes =
        [
            (P.UsersList, "staff names (placeholder staff accounts are named after broadcast senders only)"),
            (P.ReferralRunsList, "referral runs (referrals are imported without their run)"),
            (P.ReferralPartnersList, "referral partners (referrals are imported without their partner)"),
            (P.DentalByVisit, "dental consultations"),
            (P.OrdersListPending, "pending orders (the stock reserved for them is imported as plain active stock)"),
            (P.FilesByVisit, "dental attachments"),
        ];
        return routes.Where(x => upstream.IsUnavailable(x.Procedure))
            .Select(x => $"tRPC source: this upstream has no {x.Procedure} route: {x.Lost} not imported");
    }

    /// <summary>
    /// Reads all upstream data. Upstream's list queries return every row (no pagination), except
    /// <c>broadcastsRouter.list</c>, which caps at 200 unless <c>since</c> is given: with
    /// <c>since: 0</c> it returns every broadcast. Vitals, eyesight and consults have no list
    /// query, so they are read per visit; puberty per vitals record.
    /// </summary>
    public static async Task<UpstreamSnapshot> FetchAsync(UpstreamClient upstream, Action<string> log, CancellationToken ct)
    {
        async Task<IReadOnlyList<T>> List<T>(string procedure, object? input = null)
        {
            var rows = await upstream.QueryIfAvailableAsync<List<T>>(
                procedure,
                input,
                ct,
                message => log($"  skipping unavailable procedure: {message}")
            );
            if (rows is null)
            {
                return [];
            }

            log($"  {procedure}: {rows.Count}");
            return rows;
        }

        log("Fetching upstream data (read-only queries)...");
        var villages = await List<UpVillageCode>(P.VillageCodesList, new { includeHidden = true });
        var patients = await List<UpPatient>(P.PatientsList);
        var visits = await List<UpVisit>(P.VisitsList);
        var partners = await List<UpReferralPartner>(P.ReferralPartnersList);
        var ingredients = await List<UpIngredient>(P.IngredientsList);
        var brands = await List<UpBrand>(P.BrandsList);
        var stock = await List<UpStock>(P.StockList);
        var referrals = await List<UpReferral>(P.ReferralsList);
        var runs = await List<UpReferralRun>(P.ReferralRunsList);
        // Names for the placeholder staff accounts (an upstream without a users router leaves them null).
        var users = await List<UpUser>(P.UsersList);
        var broadcasts = await List<UpBroadcast>(P.BroadcastsList, new { since = 0 });
        var pendingVisits = await List<UpPendingVisit>(P.OrdersListPending);

        // Per-visit records. The client's semaphore bounds how many run at once.
        log($"Fetching per-visit records for {visits.Count} visits...");
        var completedVisits = 0;
        var perVisit = await Task.WhenAll(
            visits.Select(async visit =>
            {
                var onMissing = (string message) => log($"  skipping unavailable procedure: {message}");
                var vitals = await upstream.QueryIfAvailableAsync<UpVitals>(P.VitalsByVisit, new { visitId = visit.Id }, ct, onMissing);
                var eyesight = await upstream.QueryIfAvailableAsync<UpEyesight>(P.EyesightByVisit, new { visitId = visit.Id }, ct, onMissing);
                var consults = await upstream.QueryIfAvailableAsync<List<UpConsult>>(P.ConsultsByVisit, new { visitId = visit.Id }, ct, onMissing) ?? [];
                var puberty = vitals is null
                    ? null
                    : await upstream.QueryIfAvailableAsync<UpPuberty>(P.PubertyByVitals, new { vitalId = vitals.Id }, ct, onMissing);
                var dental = await upstream.QueryIfAvailableAsync<UpDental>(P.DentalByVisit, new { visitId = visit.Id }, ct, onMissing);
                var dentalFiles = await upstream.QueryIfAvailableAsync<List<UpFile>>(P.FilesByVisit, new { visitId = visit.Id }, ct, onMissing) ?? [];
                var completed = Interlocked.Increment(ref completedVisits);
                if (completed % 100 == 0 || completed == visits.Count)
                {
                    log($"  per-visit records: {completed}/{visits.Count}");
                }

                return (vitals, eyesight, consults, puberty, dental, dentalFiles, visitId: visit.Id);
            })
        );
        log($"  per-visit queries for {visits.Count} visits done");

        return new UpstreamSnapshot
        {
            VillageCodes = villages,
            Patients = patients,
            Visits = visits,
            Vitals = [.. perVisit.Select(x => x.vitals).OfType<UpVitals>()],
            Eyesight = [.. perVisit.Select(x => x.eyesight).OfType<UpEyesight>()],
            Consults = [.. perVisit.SelectMany(x => x.consults)],
            Puberty = [.. perVisit.Select(x => x.puberty).OfType<UpPuberty>()],
            Referrals = referrals,
            ReferralRuns = runs,
            ReferralPartners = partners,
            Ingredients = ingredients,
            Brands = brands,
            Stock = stock,
            Broadcasts = broadcasts,
            Users = upstream.IsUnavailable(P.UsersList) ? null : users,
            // A dental router that answers 404 means this upstream predates the dental tables.
            Dental = upstream.IsUnavailable(P.DentalByVisit) ? null : [.. perVisit.Select(x => x.dental).OfType<UpDental>()],
            DentalAttachments = upstream.IsUnavailable(P.FilesByVisit)
                ? null
                : [.. perVisit.SelectMany(x => x.dentalFiles.Select(f => new UpDentalAttachment(x.visitId, f.Id)))],
            Orders = upstream.IsUnavailable(P.OrdersListPending) ? null : PendingOrders(pendingVisits),
            OrderItems = [.. pendingVisits.SelectMany(v => v.Orders ?? []).SelectMany(o => (o.Items ?? []).Select(i => new UpOrderItem(o.Id, i.StockId)))],
            Notes = [.. TrpcLimitations, .. Unavailable(upstream)],
        };
    }

    /// <summary>
    /// <c>listPending</c> groups orders under their visit and names no consult: the importer finds it
    /// through the visit.
    /// </summary>
    private static List<UpOrder> PendingOrders(IReadOnlyList<UpPendingVisit> visits) =>
        [.. visits.SelectMany(v => (v.Orders ?? []).Select(o =>
            new UpOrder(o.Id, null, o.DosageInstructions, "PENDING", o.Quantity, v.VisitId, o.ActiveIngredientName)))];
}
