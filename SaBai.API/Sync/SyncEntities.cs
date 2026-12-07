namespace SaBai.API.Sync;

/// <summary>
/// One change waiting to be sent to the legacy database. Written by <see cref="SyncOutboxInterceptor"/>
/// in the same transaction as the change, so a change is never saved without being queued.
/// Removed by the worker once the row has been written upstream.
/// </summary>
public sealed class SyncOutboxEntry
{
    /// <summary>Position in the queue; changes are sent in this order.</summary>
    public long Seq { get; set; }

    /// <summary>The synced entity's type name (<c>nameof(Patient)</c>, ...).</summary>
    public required string EntityType { get; set; }

    public Guid EntityId { get; set; }

    /// <summary>True when the row was deleted here and must be deleted upstream.</summary>
    public bool IsDelete { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public int Attempts { get; set; }

    public DateTimeOffset NextAttemptAt { get; set; }

    public string? LastError { get; set; }
}

/// <summary>
/// The upstream key of a row created here. Rows imported from upstream need no entry: their id
/// is derived from the upstream id (<see cref="DeterministicIds"/>) and can be turned back.
/// </summary>
public sealed class SyncIdMap
{
    /// <summary>Upstream table name (<c>patients</c>, ...).</summary>
    public required string UpstreamTable { get; set; }

    public Guid LocalId { get; set; }

    /// <summary>The upstream key: an integer for serial keys, a UUID for <c>users</c> and <c>referral_partners</c>.</summary>
    public required string UpstreamId { get; set; }
}
