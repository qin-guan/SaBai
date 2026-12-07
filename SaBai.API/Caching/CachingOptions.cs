namespace SaBai.API.Caching;

/// <summary>
/// In-memory caching that keeps repeated reads off the database and object storage
/// (section <c>Caching</c>).
/// </summary>
public sealed class CachingOptions
{
    public const string SectionName = "Caching";

    /// <summary>
    /// Longest time a shared list read (<see cref="SharedReadCache"/>) is reused. Writes through
    /// this API invalidate it at once; this only bounds how long a write made elsewhere (another
    /// API instance, the importer, a SQL console) can go unseen. Zero turns the cache off.
    /// </summary>
    public TimeSpan SharedReadTtl { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>Longest time one shared list read may take before it is abandoned.</summary>
    public TimeSpan SharedReadTimeout { get; set; } = TimeSpan.FromMinutes(1);

    /// <summary>Memory given to cached photos and files (<see cref="StoredObjectCache"/>). Zero turns it off.</summary>
    public long StoredObjectCacheBytes { get; set; } = 128L * 1024 * 1024;

    /// <summary>Objects larger than this are streamed from the bucket and never kept in memory.</summary>
    public long StoredObjectMaxBytes { get; set; } = 2L * 1024 * 1024;

    /// <summary>A cached object not read for this long is dropped.</summary>
    public TimeSpan StoredObjectSlidingExpiration { get; set; } = TimeSpan.FromHours(6);
}
