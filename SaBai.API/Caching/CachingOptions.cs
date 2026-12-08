namespace SaBai.API.Caching;

/// <summary>
/// In-memory caching (<see cref="Microsoft.Extensions.Caching.Hybrid.HybridCache"/>) that keeps
/// repeated reads off the database and object storage (section <c>Caching</c>).
/// </summary>
public sealed class CachingOptions
{
    public const string SectionName = "Caching";

    /// <summary>
    /// Longest time a shared list read is reused. Writes through this API invalidate it at once;
    /// this only bounds how long a write made elsewhere (another API instance, the importer, a SQL
    /// console) can go unseen.
    /// </summary>
    public TimeSpan ListExpiration { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>How long a downloaded photo or file stays cached.</summary>
    public TimeSpan StoredObjectExpiration { get; set; } = TimeSpan.FromHours(6);

    /// <summary>Clinical files larger than this are streamed from the bucket and never cached.</summary>
    public long MaxCachedFileBytes { get; set; } = 2L * 1024 * 1024;

    /// <summary>
    /// Size limit of the in-memory cache, in bytes. Photos and files count their length; HybridCache
    /// estimates other entries. The least recently used entries are dropped when it is full.
    /// </summary>
    public long MemoryLimitBytes { get; set; } = 256L * 1024 * 1024;
}
