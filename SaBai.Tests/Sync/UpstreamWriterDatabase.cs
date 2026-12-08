using Npgsql;
using SaBai.Tests.Support;

namespace SaBai.Tests.Sync;

/// <summary>
/// One upstream database for the tests that run the real write-back writer: built once per test session from
/// upstream's schema fixture plus its stock-change trigger. Sync is off in the test API, so only these tests write
/// to it, and they run one at a time (<see cref="NotInParallelKey"/>) because the SaBai side keeps the matching upstream keys
/// in <c>SyncIdMap</c>, which is cleared when the database is built.
/// </summary>
internal static class UpstreamWriterDatabase
{
    public const string NotInParallelKey = "UpstreamWriter";

    private const string Name = "sabai_sync_writer_fixture";
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static string? _connectionString;

    public static async Task<string> ConnectionStringAsync(AppFixture fixture)
    {
        await Gate.WaitAsync();
        try
        {
            if (_connectionString is not null)
            {
                return _connectionString;
            }

            var sabai = (await fixture.App.GetConnectionStringAsync("sabai"))!;
            var server = new NpgsqlConnectionStringBuilder(sabai) { Database = "postgres" };
            await ExecuteAsync(server.ConnectionString, $"DROP DATABASE IF EXISTS {Name} WITH (FORCE)");
            await ExecuteAsync(server.ConnectionString, $"CREATE DATABASE {Name}");
            var upstream = new NpgsqlConnectionStringBuilder(server.ConnectionString) { Database = Name }.ConnectionString;
            foreach (var file in new[] { "upstream-database-schema.sql", "upstream-database-stock-trigger.sql", "upstream-database-dental-referrals.sql" })
            {
                await ExecuteAsync(
                    upstream,
                    await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Import", "Fixtures", file))
                );
            }

            // Keys remembered from an earlier session point into the upstream database that was just replaced.
            await ExecuteAsync(sabai, "DELETE FROM \"SyncIdMap\"");
            return _connectionString = upstream;
        }
        finally
        {
            Gate.Release();
        }
    }

    private static async Task ExecuteAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
