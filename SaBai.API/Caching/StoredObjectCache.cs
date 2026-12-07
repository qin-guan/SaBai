using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using SaBai.API.Storage;

namespace SaBai.API.Caching;

/// <summary>
/// Keeps recently downloaded bucket objects (patient photos, clinical files) in memory, so a
/// photo shown on many devices is fetched from object storage once instead of once per view.
/// </summary>
/// <remarks>
/// Every object is stored under a key that is never reused for other content (a new photo or
/// file gets a new random key), so a cached copy can never be out of date and needs no
/// invalidation. Objects larger than <see cref="CachingOptions.StoredObjectMaxBytes"/> are
/// streamed straight through and not kept. The cache is bounded by
/// <see cref="CachingOptions.StoredObjectCacheBytes"/>; the least recently used objects are
/// dropped first when it is full.
/// </remarks>
public sealed class StoredObjectCache : IDisposable
{
    private readonly IAmazonS3 _s3;
    private readonly RustFsSettings _storage;
    private readonly CachingOptions _options;
    private readonly MemoryCache? _cache;

    public StoredObjectCache(
        IAmazonS3 s3,
        RustFsSettings storage,
        IOptions<CachingOptions> options
    )
    {
        _s3 = s3;
        _storage = storage;
        _options = options.Value;
        if (_options.StoredObjectCacheBytes > 0)
        {
            _cache = new MemoryCache(
                new MemoryCacheOptions
                {
                    SizeLimit = _options.StoredObjectCacheBytes,
                    // Drop a quarter when full, so a burst of new photos does not compact on every insert.
                    CompactionPercentage = 0.25,
                }
            );
        }
    }

    /// <summary>An object's content, from memory or else from the bucket.</summary>
    /// <exception cref="AmazonS3Exception">The bucket could not be read (404 if the key is missing).</exception>
    public async Task<StoredObject> GetAsync(string key, CancellationToken ct)
    {
        if (_cache?.TryGetValue(key, out byte[]? cached) == true && cached is not null)
        {
            return new StoredObject(new MemoryStream(cached, writable: false), cached.LongLength);
        }

        var response = await _s3.GetObjectAsync(
            new GetObjectRequest { BucketName = _storage.Bucket, Key = key },
            ct
        );

        var length = response.ContentLength;
        if (_cache is null || length <= 0 || length > _options.StoredObjectMaxBytes)
        {
            // Too large to keep: the caller streams it and disposes the response with the stream.
            return new StoredObject(new OwnedResponseStream(response), length);
        }

        byte[] bytes;
        using (response)
        {
            bytes = new byte[length];
            await response.ResponseStream.ReadExactlyAsync(bytes, ct);
        }

        _cache.Set(
            key,
            bytes,
            new MemoryCacheEntryOptions
            {
                Size = bytes.LongLength,
                SlidingExpiration = _options.StoredObjectSlidingExpiration,
            }
        );
        return new StoredObject(new MemoryStream(bytes, writable: false), bytes.LongLength);
    }

    /// <summary>Forgets an object (when it is deleted from the bucket).</summary>
    public void Forget(string? key)
    {
        if (!string.IsNullOrEmpty(key))
        {
            _cache?.Remove(key);
        }
    }

    public void Dispose() => _cache?.Dispose();

    /// <summary>The S3 response stream, which also disposes the response when it is disposed.</summary>
    private sealed class OwnedResponseStream(GetObjectResponse response) : Stream
    {
        private readonly Stream _inner = response.ResponseStream;

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => _inner.Length;

        public override long Position
        {
            get => _inner.Position;
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) =>
            _inner.Read(buffer, offset, count);

        public override ValueTask<int> ReadAsync(
            Memory<byte> buffer,
            CancellationToken cancellationToken = default
        ) => _inner.ReadAsync(buffer, cancellationToken);

        public override Task<int> ReadAsync(
            byte[] buffer,
            int offset,
            int count,
            CancellationToken cancellationToken
        ) => _inner.ReadAsync(buffer, offset, count, cancellationToken);

        public override void Flush() { }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) =>
            throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                response.Dispose();
            }

            base.Dispose(disposing);
        }
    }
}

/// <summary>An object's content and its length in bytes. Dispose the stream when done.</summary>
public sealed record StoredObject(Stream Content, long Length);
