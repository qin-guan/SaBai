using Amazon.S3;
using Amazon.S3.Model;
using FastEndpoints;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;

namespace SaBai.API.Endpoints.Patients;

/// <summary>Helpers for storing a single profile photo per patient in the RustFS bucket.</summary>
public static class PatientPhoto
{
    /// <summary>Maximum accepted photo size.</summary>
    public const long MaxBytes = 10 * 1024 * 1024;

    private const long MaxPixels = 50_000_000;

    /// <summary>
    /// Longest side of a stored photo, in pixels. Larger uploads are scaled down: the app shows
    /// photos far smaller than this, and face recognition works on a reduced copy anyway.
    /// </summary>
    public const int MaxDimension = 1024;

    /// <summary>
    /// Longest side of the thumbnail stored beside each photo, for lists and banners (shown at up
    /// to 48 CSS pixels, on screens of up to three device pixels each).
    /// </summary>
    public const int ThumbnailDimension = 160;

    /// <summary>An upload within <see cref="MaxDimension"/> and this size is stored as it came.</summary>
    public const int KeepAsUploadedBytes = 150 * 1024;

    private const int JpegQuality = 85;
    private const int ThumbnailJpegQuality = 80;

    /// <summary>A photo that passed validation: its bytes, their type, and the decoded pixels.</summary>
    public readonly record struct ValidatedPhoto(byte[] Bytes, string ContentType, RgbImage Image);

    /// <summary>
    /// What to store for an upload. A photo larger than the app needs — in pixels, or in bytes
    /// (a camera capture saved at full JPEG quality) — is re-encoded as a JPEG of at most
    /// <see cref="MaxDimension"/> pixels a side, unless that would not make it smaller.
    /// </summary>
    public static (byte[] Bytes, string ContentType) ForStorage(ValidatedPhoto photo)
    {
        var withinSize = Math.Max(photo.Image.Width, photo.Image.Height) <= MaxDimension;
        if (withinSize && photo.Bytes.Length <= KeepAsUploadedBytes)
        {
            return (photo.Bytes, photo.ContentType);
        }

        var jpeg = photo.Image.EncodeJpeg(MaxDimension, JpegQuality);
        return withinSize && jpeg.Length >= photo.Bytes.Length
            ? (photo.Bytes, photo.ContentType)
            : (jpeg, FileSignatures.Jpeg);
    }

    /// <summary>The small JPEG shown in lists and banners.</summary>
    public static byte[] Thumbnail(RgbImage image) =>
        image.EncodeJpeg(ThumbnailDimension, ThumbnailJpegQuality);

    /// <summary>Where the thumbnail of the photo stored under <paramref name="key"/> is kept.</summary>
    public static string ThumbnailKey(string key)
    {
        var extension = Path.GetExtension(key);
        return string.Concat(key.AsSpan(0, key.Length - extension.Length), ".thumb.jpg");
    }

    /// <summary>
    /// Stores the thumbnail of the photo under <paramref name="key"/>. Best effort: a photo
    /// without one gets it the first time the thumbnail is asked for.
    /// </summary>
    public static async Task StoreThumbnailAsync(
        IAmazonS3 s3,
        RustFsSettings storage,
        string key,
        byte[] thumbnail,
        ILogger logger,
        CancellationToken ct
    )
    {
        try
        {
            await using var stream = new MemoryStream(thumbnail);
            await s3.PutObjectAsync(
                new PutObjectRequest
                {
                    BucketName = storage.Bucket,
                    Key = ThumbnailKey(key),
                    InputStream = stream,
                    ContentType = FileSignatures.Jpeg,
                    AutoCloseStream = false,
                    // Cloudflare R2 rejects the SDK's default chunked (streaming) signing.
                    UseChunkEncoding = false,
                },
                ct
            );
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Failed to store the thumbnail of patient photo {Key}", key);
        }
    }

    /// <summary>The object key for a photo; its extension follows the type found in its bytes.</summary>
    public static string BuildKey(Guid patientId, string contentType) =>
        $"patients/{patientId}/{Guid.NewGuid():N}{FileSignatures.ExtensionFor(contentType)}";

    /// <summary>
    /// Buffers the upload into memory and validates that it is a JPEG or PNG (by its bytes, not
    /// the client's Content-Type) that decodes, returning its bytes, their type and the decoded
    /// image. Records validation errors otherwise.
    /// </summary>
    public static async Task<ValidatedPhoto?> ReadValidatedAsync(
        IEndpoint endpoint,
        IFormFile? file,
        string property,
        CancellationToken ct
    )
    {
        if (file is null || file.Length == 0)
        {
            endpoint.ValidationFailures.Add(new(property, "An image file is required."));
            return null;
        }

        if (file.Length > MaxBytes)
        {
            endpoint.ValidationFailures.Add(new(property, "Image is too large."));
            return null;
        }

        try
        {
            await using var stream = file.OpenReadStream();
            using var buffer = new MemoryStream((int)file.Length);
            await stream.CopyToAsync(buffer, ct);
            var bytes = buffer.ToArray();

            using var probe = new MemoryStream(bytes);
            var contentType = await FileSignatures.DetectAsync(probe, ct);
            if (contentType is null || !FileSignatures.IsImage(contentType))
            {
                endpoint.ValidationFailures.Add(new(property, "Only JPEG and PNG images are allowed."));
                return null;
            }

            probe.Position = 0;
            var image = RgbImage.Decode(probe);
            if ((long)image.Width * image.Height > MaxPixels)
            {
                endpoint.ValidationFailures.Add(new(property, "Image resolution is too large."));
                return null;
            }

            return new ValidatedPhoto(bytes, contentType, image);
        }
        catch (InvalidImageException ex)
        {
            endpoint.ValidationFailures.Add(new(property, ex.Message));
            return null;
        }
    }

    /// <summary>
    /// Best-effort removal of a stored photo and its thumbnail; failures are logged, never thrown.
    /// </summary>
    public static async Task DeleteObjectAsync(
        IAmazonS3 s3,
        RustFsSettings storage,
        string? key,
        ILogger logger,
        CancellationToken ct
    )
    {
        if (string.IsNullOrWhiteSpace(key))
        {
            return;
        }

        try
        {
            await s3.DeleteObjectAsync(
                new DeleteObjectRequest { BucketName = storage.Bucket, Key = key },
                ct
            );
            // Deleting a thumbnail that was never made is not an error.
            await s3.DeleteObjectAsync(
                new DeleteObjectRequest { BucketName = storage.Bucket, Key = ThumbnailKey(key) },
                ct
            );
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to delete patient photo object {Key}", key);
        }
    }
}
