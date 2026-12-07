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

    private async Task UpsertRowAsync(SyncTable sync, string key, UpRow row)
    {
        var columns = row.Keys.ToList();
        var names = string.Join(", ", columns.Select(c => $"\"{c}\""));
        var values = string.Join(
            ", ",
            columns.Select((c, i) => row[c].Cast is { } cast ? $"CAST(@p{i} AS {cast})" : $"@p{i}")
        );
        var updates = string.Join(", ", columns.Select(c => $"\"{c}\" = EXCLUDED.\"{c}\""));
        var sql =
            $"INSERT INTO public.\"{sync.Table}\" (id, {names}) OVERRIDING SYSTEM VALUE VALUES (@id, {values}) "
            + $"ON CONFLICT (id) DO UPDATE SET {updates}";

        var parameters = new List<(string, object?)> { ("id", sync.Key == UpstreamKeyKind.Uuid ? Guid.Parse(key) : int.Parse(key)) };
        parameters.AddRange(columns.Select((c, i) => ($"p{i}", row[c].Value)));
        await ExecuteAsync(sql, [.. parameters]);

        if (sync.Table == "patients")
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
