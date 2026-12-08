using Microsoft.EntityFrameworkCore;
using Npgsql;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Sync;

/// <summary>
/// One transaction against the upstream (Supabase) database, writing one SaBai row and whatever
/// it points at that upstream does not have yet.
/// </summary>
/// <remarks>
/// Upstream keys are allocated here, before the first write, and saved in <see cref="SyncIdMap"/>
/// before the row is sent, so a crash or a retry reuses the same key and the write (an
/// <c>INSERT ... ON CONFLICT (id) DO UPDATE</c>) is idempotent. Rows imported from upstream are
/// found by turning their id back into the upstream id (<see cref="DeterministicIds"/>).
/// </remarks>
public sealed class UpstreamSession(AppDbContext db, NpgsqlConnection connection, NpgsqlTransaction transaction)
{
    private readonly Dictionary<(string Table, Guid Local), string> _keys = [];
    private readonly HashSet<(string Table, Guid Local)> _inProgress = [];
    private Dictionary<string, List<Guid>>? _upstreamGuids;

    // ---- Resolving keys ----------------------------------------------------------------------

    public async Task<int> IdAsync(string table, Guid local) => int.Parse(await KeyAsync(table, local));

    public async Task<int?> IdAsync(string table, Guid? local) =>
        local is { } id ? await IdAsync(table, id) : null;

    public async Task<Guid> UuidAsync(string table, Guid local) => Guid.Parse(await KeyAsync(table, local));

    public async Task<Guid?> UuidAsync(string table, Guid? local) =>
        local is { } id ? await UuidAsync(table, id) : null;

    /// <summary>The upstream key of a SaBai row, writing the row first when upstream has never seen it.</summary>
    private async Task<string> KeyAsync(string table, Guid local)
    {
        if (_keys.TryGetValue((table, local), out var cached))
        {
            return cached;
        }

        var key = await FindKeyAsync(table, local);
        if (key is null)
        {
            if (table == UpstreamTables.Users)
            {
                key = await CreateUserAsync(local);
            }
            else
            {
                var sync = UpstreamTables.ByTable[table];
                var entity =
                    await sync.Load(db, local, CancellationToken.None)
                    ?? throw new InvalidOperationException($"{sync.EntityType} {local} was deleted before it could be sent.");
                key = await WriteAsync(sync, local, entity);
            }
        }

        _keys[(table, local)] = key;
        return key;
    }

    /// <summary>The key if upstream already has the row (created there, imported, or sent before); no write.</summary>
    private async Task<string?> FindKeyAsync(string table, Guid local)
    {
        var mapped = await db
            .Set<SyncIdMap>()
            .AsNoTracking()
            .Where(x => x.UpstreamTable == table && x.LocalId == local)
            .Select(x => x.UpstreamId)
            .FirstOrDefaultAsync();
        if (mapped is not null)
        {
            return mapped;
        }

        var key = UpstreamTables.ByTable.TryGetValue(table, out var sync) ? sync.Key : UpstreamKeyKind.Uuid;
        if (key == UpstreamKeyKind.Int)
        {
            return DeterministicIds.TryUpstreamId(table, local, out var id) ? id.ToString() : null;
        }

        // UUID keys cannot be turned back from the hashed id; the tables are small, so compare.
        _upstreamGuids ??= [];
        if (!_upstreamGuids.TryGetValue(table, out var ids))
        {
            ids = [];
            await using var command = Command($"SELECT id FROM public.\"{table}\"");
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                ids.Add(reader.GetGuid(0));
            }

            _upstreamGuids[table] = ids;
        }

        foreach (var upstreamId in ids)
        {
            var derived = table switch
            {
                UpstreamTables.Users => DeterministicIds.User(upstreamId),
                "referral_partners" => DeterministicIds.ReferralPartner(upstreamId),
                _ => Guid.Empty,
            };
            if (derived == local)
            {
                return upstreamId.ToString();
            }
        }

        return null;
    }

    /// <summary>
    /// A staff member upstream has no row for gets one without a Supabase login (<c>auth_user_id</c> is
    /// null), so that what they wrote (a consult, a referral) has an author there.
    /// </summary>
    private async Task<string> CreateUserAsync(Guid local)
    {
        var staff =
            await db.Set<StaffUser>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == local)
            ?? throw new InvalidOperationException($"Staff user {local} does not exist.");
        var id = Guid.NewGuid();
        await ExecuteAsync(
            "INSERT INTO public.users (id, name) VALUES (@id, @name)",
            ("id", id),
            ("name", UpstreamTables.Trunc(string.IsNullOrWhiteSpace(staff.Nickname) ? staff.UserName ?? "staff" : staff.Nickname))
        );
        await RememberAsync(UpstreamTables.Users, local, id.ToString());
        _upstreamGuids = null;
        return id.ToString();
    }

    private async Task RememberAsync(string table, Guid local, string upstreamId)
    {
        db.Set<SyncIdMap>().Add(new SyncIdMap { UpstreamTable = table, LocalId = local, UpstreamId = upstreamId });
        await db.SaveChangesAsync();
    }

    // ---- Writing rows ------------------------------------------------------------------------

    /// <summary>Sends the current state of a SaBai row. A row that no longer exists here is skipped (its delete follows).</summary>
    public async Task UpsertAsync(SyncTable sync, Guid local)
    {
        var entity = await sync.Load(db, local, CancellationToken.None);
        if (entity is null)
        {
            return;
        }

        var key = await FindKeyAsync(sync.Table, local);
        if (key is not null)
        {
            _keys[(sync.Table, local)] = key;
        }

        await WriteAsync(sync, local, entity);
    }

    private async Task<string> WriteAsync(SyncTable sync, Guid local, object entity)
    {
        if (!_inProgress.Add((sync.Table, local)))
        {
            throw new InvalidOperationException($"{sync.EntityType} {local} depends on itself.");
        }

        try
        {
            var key = _keys.TryGetValue((sync.Table, local), out var known)
                ? known
                : await FindKeyAsync(sync.Table, local) ?? await AllocateAsync(sync, local, entity);
            _keys[(sync.Table, local)] = key;

            var row = await sync.Map(entity, this);
            await UpsertRowAsync(sync, key, row);
            if (sync.After is not null)
            {
                await sync.After(entity, this, key);
            }

            return key;
        }
        finally
        {
            _inProgress.Remove((sync.Table, local));
        }
    }

    private async Task<string> AllocateAsync(SyncTable sync, Guid local, object entity)
    {
        string key;
        if (sync.Key == UpstreamKeyKind.Uuid)
        {
            key = local.ToString();
        }
        else
        {
            var preferred = sync.PreferredId?.Invoke(entity);
            var taken =
                preferred is { } wanted
                && await ScalarAsync($"SELECT 1 FROM public.\"{sync.Table}\" WHERE id = @id", ("id", wanted)) is not null;
            key = preferred is { } free && !taken
                ? free.ToString()
                : (await ScalarAsync($"SELECT nextval(pg_get_serial_sequence('public.{sync.Table}', 'id'))"))!.ToString()!;
        }

        await RememberAsync(sync.Table, local, key);
        return key;
    }

    private Task UpsertRowAsync(SyncTable sync, string key, UpRow row) => UpsertRowAsync(sync.Table, sync.Key, key, row);

    private async Task UpsertRowAsync(string table, UpstreamKeyKind kind, string key, UpRow row)
    {
        var columns = row.Keys.ToList();
        var names = string.Join(", ", columns.Select(c => $"\"{c}\""));
        var values = string.Join(
            ", ",
            columns.Select((c, i) => row[c].Cast is { } cast ? $"CAST(@p{i} AS {cast})" : $"@p{i}")
        );
        var updates = string.Join(", ", columns.Select(c => $"\"{c}\" = EXCLUDED.\"{c}\""));
        var sql =
            $"INSERT INTO public.\"{table}\" (id, {names}) OVERRIDING SYSTEM VALUE VALUES (@id, {values}) "
            + $"ON CONFLICT (id) DO UPDATE SET {updates}";

        var parameters = new List<(string, object?)> { ("id", kind == UpstreamKeyKind.Uuid ? Guid.Parse(key) : int.Parse(key)) };
        parameters.AddRange(columns.Select((c, i) => ($"p{i}", row[c].Value)));
        await ExecuteAsync(sql, [.. parameters]);

        if (table == "patients")
        {
            // A patient keeps its card number as upstream id, which the sequence has not handed out.
            await ExecuteAsync(
                "SELECT setval(pg_get_serial_sequence('public.patients', 'id'), "
                    + "GREATEST((SELECT max(id) FROM public.patients), nextval(pg_get_serial_sequence('public.patients', 'id'))))"
            );
        }
    }

    /// <summary>Deletes the upstream row of a SaBai row deleted here. Never sent upstream: nothing to do.</summary>
    public async Task DeleteAsync(SyncTable sync, Guid local)
    {
        var key = await FindKeyAsync(sync.Table, local);
        if (key is null)
        {
            return;
        }

        if (sync.BeforeDelete is not null)
        {
            await sync.BeforeDelete(this, key);
        }

        await ExecuteAsync(
            $"DELETE FROM public.\"{sync.Table}\" WHERE id = @id",
            ("id", sync.Key == UpstreamKeyKind.Uuid ? Guid.Parse(key) : int.Parse(key))
        );
        await db.Set<SyncIdMap>().Where(x => x.UpstreamTable == sync.Table && x.LocalId == local).ExecuteDeleteAsync();
    }

    // ---- Acting user -------------------------------------------------------------------------

    /// <summary>
    /// Upstream logs every change to <c>medication_stock</c> in <c>stock_changes</c> with a trigger that
    /// refuses to run without a user: <c>app.current_user_id</c> (a <c>public.users</c> id) must be set for the
    /// transaction. Sets it to the staff member who made the change here (their <c>users</c> row is created when
    /// upstream has none), so the legacy stock history lists them. With no known staff member the trigger is
    /// bypassed (<c>app.bypass_triggers</c>, upstream's own switch for seeding), so the write still goes through,
    /// just without a history row.
    /// </summary>
    public async Task ActAsAsync(Guid? staffId)
    {
        if (staffId is { } id)
        {
            var user = await UuidAsync(Users, id);
            await ExecuteAsync(
                "SELECT set_config('app.current_user_id', @u, true), set_config('app.bypass_triggers', '', true)",
                ("u", user.ToString())
            );
        }
        else
        {
            await ExecuteAsync(
                "SELECT set_config('app.current_user_id', '', true), set_config('app.bypass_triggers', 'true', true)"
            );
        }
    }

    private const string Users = UpstreamTables.Users;

    /// <summary>The staff member whose email or username is <paramref name="name"/> (what a broadcast records as its sender).</summary>
    public async Task<Guid?> StaffIdAsync(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return null;
        }

        var normalized = name.Trim().ToUpperInvariant();
        return await db
            .Set<StaffUser>()
            .AsNoTracking()
            .Where(x => x.NormalizedEmail == normalized || x.NormalizedUserName == normalized)
            .Select(x => (Guid?)x.Id)
            .FirstOrDefaultAsync();
    }

    // ---- Order reservations ------------------------------------------------------------------

    /// <summary>
    /// <see cref="SyncIdMap.UpstreamTable"/> of the stock rows made for an order's reservations. They are rows of
    /// <c>medication_stock</c> upstream, keyed by the (order, batch) pair, and never rows of SaBai.
    /// </summary>
    private const string ReservationTable = "medication_stock:reservation";

    /// <summary>
    /// The upstream <c>medication_stock</c> id of the row that holds one order's units of one batch. Upstream
    /// reserves whole stock rows by status, SaBai reserves a quantity on a batch, so each allocation gets a row
    /// of its own (the way upstream splits a batch when an order takes part of it): <c>reserved</c> while the
    /// order is pending, <c>dispensed</c> once handed out. The key is allocated once and remembered.
    /// </summary>
    public async Task<int> ReservationKeyAsync(Guid orderId, Guid stockId)
    {
        var local = DeterministicIds.For("order_reservations", $"{orderId:D}:{stockId:D}");
        var mapped = await db
            .Set<SyncIdMap>()
            .AsNoTracking()
            .Where(x => x.UpstreamTable == ReservationTable && x.LocalId == local)
            .Select(x => x.UpstreamId)
            .FirstOrDefaultAsync();
        if (mapped is not null)
        {
            return int.Parse(mapped);
        }

        var key = (await ScalarAsync("SELECT nextval(pg_get_serial_sequence('public.medication_stock', 'id'))"))!.ToString()!;
        await RememberAsync(ReservationTable, local, key);
        return int.Parse(key);
    }

    /// <summary>
    /// Writes the reservation rows of every order that holds, or handed out, units of this batch (cancelled
    /// orders hold none). Called after the batch itself is written, so a changed location, expiry or remark
    /// reaches the rows a pharmacist picks from upstream.
    /// </summary>
    public async Task WriteReservationsAsync(Guid stockId)
    {
        var stock = await db.Set<MedicationStock>().IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(x => x.Id == stockId);
        if (stock is null)
        {
            return;
        }

        var held = await db
            .Set<OrderAllocation>()
            .AsNoTracking()
            .Where(x => x.StockId == stockId && x.Order.Status != OrderStatus.Cancelled)
            .Select(x => new
            {
                x.OrderId,
                x.Quantity,
                x.Order.Status,
                Actor = x.Order.DispensedById ?? x.Order.UpdatedByUserId,
            })
            .ToListAsync();
        if (held.Count == 0)
        {
            return;
        }

        var brand = await IdAsync("medication_brands", stock.MedicationBrandId);
        var table = UpstreamTables.ByTable["medication_stock"];
        foreach (var allocation in held)
        {
            await ActAsAsync(allocation.Actor ?? stock.UpdatedByUserId);
            var key = await ReservationKeyAsync(allocation.OrderId, stockId);
            var row = new UpRow()
                .Set("medication_brand_id", brand)
                .Set("quantity", allocation.Quantity)
                .Set("expiry", UpstreamTables.Ts(stock.Expiry))
                .Set("location", UpstreamTables.Trunc(stock.Location))
                .Set(
                    "stock_status",
                    allocation.Status == OrderStatus.Dispensed ? "dispensed" : "reserved",
                    "public.medication_status"
                )
                .Set("remarks", stock.Remarks);
            await UpsertRowAsync(table, key.ToString(), row);
        }
    }

    /// <summary>
    /// Makes an order's <c>order_items</c> point at exactly the <paramref name="items"/> (stock ids upstream). A
    /// reservation row the order no longer uses (cancelled, changed, reallocated, deleted) is emptied and put back
    /// to <c>active</c>, as upstream puts a cancelled order's stock back; it is kept rather than deleted because
    /// upstream's stock history refers to it. Rows that are not reservation rows (an imported order's own batches)
    /// are only unlinked.
    /// </summary>
    public async Task SetOrderItemsAsync(int orderId, IReadOnlyCollection<int> items, Guid? actor)
    {
        await ActAsAsync(actor);
        var current = new List<int>();
        await using (var command = Command("SELECT stock_id FROM public.order_items WHERE order_id = @o", ("o", orderId)))
        await using (var reader = await command.ExecuteReaderAsync())
        {
            while (await reader.ReadAsync())
            {
                current.Add(reader.GetInt32(0));
            }
        }

        foreach (var stockId in current.Except(items))
        {
            var isReservation = await db
                .Set<SyncIdMap>()
                .AsNoTracking()
                .AnyAsync(x => x.UpstreamTable == ReservationTable && x.UpstreamId == stockId.ToString());
            if (isReservation)
            {
                await ExecuteAsync(
                    "UPDATE public.medication_stock SET quantity = 0, stock_status = CAST('active' AS public.medication_status) WHERE id = @id",
                    ("id", stockId)
                );
            }
        }

        await ExecuteAsync("DELETE FROM public.order_items WHERE order_id = @o", ("o", orderId));
        foreach (var stockId in items.Distinct())
        {
            await ExecuteAsync(
                "INSERT INTO public.order_items (order_id, stock_id) VALUES (@o, @s)",
                ("o", orderId),
                ("s", stockId)
            );
        }
    }

    // ---- Upstream's schema -------------------------------------------------------------------

    private readonly Dictionary<(string Table, string Column), bool> _columns = [];

    /// <summary>Whether upstream's table has the column (for changes newer upstream migrations made).</summary>
    public async Task<bool> HasColumnAsync(string table, string column)
    {
        if (!_columns.TryGetValue((table, column), out var exists))
        {
            exists =
                await ScalarAsync(
                    "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = @t AND column_name = @c",
                    ("t", table),
                    ("c", column)
                ) is not null;
            _columns[(table, column)] = exists;
        }

        return exists;
    }

    /// <summary>The upstream key of a SaBai row if upstream already has it; never writes.</summary>
    public async Task<string?> ExistingKeyAsync(string table, Guid local) =>
        _keys.TryGetValue((table, local), out var key) ? key : await FindKeyAsync(table, local);

    /// <summary>Whether a query returns a row.</summary>
    public async Task<bool> ExistsAsync(string sql, params (string Name, object? Value)[] parameters) =>
        await ScalarAsync(sql, parameters) is not null;

    /// <summary>Updates the given columns of the rows of <paramref name="table"/> that <paramref name="where"/> selects.</summary>
    public async Task<int> UpdateWhereAsync(string table, UpRow row, string where, params (string Name, object? Value)[] parameters)
    {
        var columns = row.Keys.ToList();
        var sets = string.Join(
            ", ",
            columns.Select((c, i) => row[c].Cast is { } cast ? $"\"{c}\" = CAST(@u{i} AS {cast})" : $"\"{c}\" = @u{i}")
        );
        var all = new List<(string, object?)>(parameters);
        all.AddRange(columns.Select((c, i) => ($"u{i}", row[c].Value)));
        return await ExecuteAsync($"UPDATE public.\"{table}\" SET {sets} WHERE {where}", [.. all]);
    }

    // ---- SQL ---------------------------------------------------------------------------------

    public async Task<int> ExecuteAsync(string sql, params (string Name, object? Value)[] parameters)
    {
        await using var command = Command(sql, parameters);
        return await command.ExecuteNonQueryAsync();
    }

    private async Task<object?> ScalarAsync(string sql, params (string Name, object? Value)[] parameters)
    {
        await using var command = Command(sql, parameters);
        return await command.ExecuteScalarAsync();
    }

    private NpgsqlCommand Command(string sql, params (string Name, object? Value)[] parameters)
    {
        var command = new NpgsqlCommand(sql, connection, transaction);
        foreach (var (name, value) in parameters)
        {
            command.Parameters.Add(new NpgsqlParameter(name, value ?? DBNull.Value));
        }

        return command;
    }
}
