namespace SaBai.API.Sync;

/// <summary>
/// Settings for the write-back to the legacy Supabase Postgres database (section
/// <c>UpstreamSync</c>). Off unless <see cref="Enabled"/> is set and a connection string is given.
/// </summary>
public sealed class UpstreamSyncOptions
{
    public const string Section = "UpstreamSync";

    /// <summary>Turns the write-back on. Changes made while it is off are not sent later.</summary>
    public bool Enabled { get; set; }

    /// <summary>
    /// Connection string of the Supabase Postgres database (use the direct or session-pooler
    /// connection, not the transaction pooler: the sync takes advisory locks and uses transactions).
    /// Set it through the environment (<c>UpstreamSync__ConnectionString</c>), never in a file.
    /// </summary>
    public string? ConnectionString { get; set; }

    /// <summary>Outbox rows read per round.</summary>
    public int BatchSize { get; set; } = 200;

    /// <summary>How long the worker sleeps when the outbox is empty before looking again anyway.</summary>
    public TimeSpan PollInterval { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>Longest wait before a failing row is retried.</summary>
    public TimeSpan MaxRetryDelay { get; set; } = TimeSpan.FromMinutes(5);

    public bool IsActive => Enabled && !string.IsNullOrWhiteSpace(ConnectionString);
}
