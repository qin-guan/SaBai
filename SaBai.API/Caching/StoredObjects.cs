using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using SaBai.API.Storage;

namespace SaBai.API.Caching;

/// <summary>
/// Reads bucket objects (patient photos, clinical files) through <see cref="HybridCache"/>, so a
/// photo shown on many devices is fetched from object storage once instead of once per view.
/// </summary>
/// <remarks>
/// Every object is stored under a key that is never reused for other content (a new photo or file
/// gets a new random key), so a cached copy is never out of date and needs no invalidation.
/// </remarks>
public sealed class StoredObjects(
    HybridCache cache,
    IAmazonS3 s3,
    RustFsSettings storage,
    IOptions<CachingOptions> options
)
{
    /// <summary>An object's content, from the cache or else from the bucket.</summary>
    /// <exception cref="AmazonS3Exception">The bucket could not be read (404 if the key is missing).</exception>
    public ValueTask<byte[]> GetBytesAsync(string key, CancellationToken ct)
    {
        var expiration = options.Value.StoredObjectExpiration;
        return cache.GetOrCreateAsync(
            CacheKey(key),
            (s3, storage.Bucket, key),
            static async (state, token) =>
            {
                using var response = await state.s3.GetObjectAsync(
                    new GetObjectRequest { BucketName = state.Bucket, Key = state.key },
                    token
                );
                using var buffer = new MemoryStream();
                await response.ResponseStream.CopyToAsync(buffer, token);
                return buffer.ToArray();
            },
            new HybridCacheEntryOptions { Expiration = expiration, LocalCacheExpiration = expiration },
            cancellationToken: ct
        );
    }

    /// <summary>The object streamed straight from the bucket, not cached (large files).</summary>
    public Task<GetObjectResponse> GetUncachedAsync(string key, CancellationToken ct) =>
        s3.GetObjectAsync(new GetObjectRequest { BucketName = storage.Bucket, Key = key }, ct);

    /// <summary>Drops an object from the cache (when it is deleted from the bucket).</summary>
    public ValueTask ForgetAsync(string? key) =>
        string.IsNullOrEmpty(key) ? ValueTask.CompletedTask : cache.RemoveAsync(CacheKey(key));

    private static string CacheKey(string key) => $"object:{key}";
}
