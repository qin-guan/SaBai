using System.Net.Http.Headers;
using Microsoft.AspNetCore.Http;
using SaBai.API.Endpoints.Patients;
using SaBai.API.FaceRecognition;
using SaBai.API.Storage;
using SaBai.Tests.Support;
using SkiaSharp;

namespace SaBai.Tests.Patients;

/// <summary>
/// Patient photos are stored no larger than the app needs, with a thumbnail for lists, and a
/// browser that already holds the current photo is told so instead of being sent it again.
/// </summary>
public sealed class PatientPhotoStorageTests
{
    [Test]
    public async Task ForStorage_KeepsASmallUploadAsItCame()
    {
        var bytes = Photo(300, 200, SKEncodedImageFormat.Png);

        var (stored, contentType) = PatientPhoto.ForStorage(Validated(bytes, FileSignatures.Png));

        await Assert.That(stored).IsSameReferenceAs(bytes);
        await Assert.That(contentType).IsEqualTo(FileSignatures.Png);
    }

    [Test]
    public async Task ForStorage_ScalesALargePhotoDownToAJpeg()
    {
        var bytes = Photo(3000, 2000, SKEncodedImageFormat.Jpeg, quality: 100);

        var (stored, contentType) = PatientPhoto.ForStorage(Validated(bytes, FileSignatures.Jpeg));

        var image = RgbImage.Decode(new MemoryStream(stored));
        await Assert.That(contentType).IsEqualTo(FileSignatures.Jpeg);
        await Assert.That(image.Width).IsEqualTo(PatientPhoto.MaxDimension);
        await Assert.That(image.Height).IsEqualTo(683);
        await Assert.That(stored.Length).IsLessThan(bytes.Length);
    }

    [Test]
    public async Task ForStorage_ReencodesACameraCaptureSavedAtFullQuality()
    {
        // 720×720 at JPEG quality 100, as the app's camera capture used to send.
        var bytes = Photo(720, 720, SKEncodedImageFormat.Jpeg, quality: 100);
        await Assert.That(bytes.Length).IsGreaterThan(PatientPhoto.KeepAsUploadedBytes);

        var (stored, contentType) = PatientPhoto.ForStorage(Validated(bytes, FileSignatures.Jpeg));

        var image = RgbImage.Decode(new MemoryStream(stored));
        await Assert.That(contentType).IsEqualTo(FileSignatures.Jpeg);
        await Assert.That(image.Width).IsEqualTo(720);
        await Assert.That(image.Height).IsEqualTo(720);
        await Assert.That(stored.Length).IsLessThan(bytes.Length / 2);
    }

    [Test]
    public async Task Thumbnail_IsASmallJpegWithThePhotosProportions()
    {
        var photo = RgbImage.Decode(new MemoryStream(Photo(1200, 600, SKEncodedImageFormat.Jpeg)));

        var thumbnail = PatientPhoto.Thumbnail(photo);

        var image = RgbImage.Decode(new MemoryStream(thumbnail));
        await Assert.That(await FileSignatures.DetectAsync(new MemoryStream(thumbnail), default))
            .IsEqualTo(FileSignatures.Jpeg);
        await Assert.That(image.Width).IsEqualTo(PatientPhoto.ThumbnailDimension);
        await Assert.That(image.Height).IsEqualTo(80);
        await Assert.That(thumbnail.Length).IsLessThan(20 * 1024);
    }

    [Test]
    public async Task Thumbnail_DoesNotEnlargeATinyPhoto()
    {
        var photo = RgbImage.Decode(new MemoryStream(SampleFiles.Png()));

        var image = RgbImage.Decode(new MemoryStream(PatientPhoto.Thumbnail(photo)));

        await Assert.That(image.Width).IsEqualTo(16);
        await Assert.That(image.Height).IsEqualTo(16);
    }

    [Test]
    public async Task EncodeJpeg_KeepsTheColours()
    {
        // Red on the left, blue on the right: a channel mix-up would swap or tint them.
        var photo = new RgbImage(64, 32);
        for (var y = 0; y < 32; y++)
        {
            for (var x = 0; x < 64; x++)
            {
                photo.Pixels[(y * 64 + x) * 3 + (x < 32 ? 0 : 2)] = 255;
            }
        }

        var image = RgbImage.Decode(new MemoryStream(photo.EncodeJpeg(64, 95)));

        var left = image.Pixels.AsSpan((16 * 64 + 8) * 3, 3).ToArray();
        var right = image.Pixels.AsSpan((16 * 64 + 56) * 3, 3).ToArray();
        await Assert.That(left[0]).IsGreaterThan((byte)200);
        await Assert.That(left[2]).IsLessThan((byte)60);
        await Assert.That(right[2]).IsGreaterThan((byte)200);
        await Assert.That(right[0]).IsLessThan((byte)60);
    }

    [Test]
    public async Task ThumbnailKey_SitsBesideThePhoto()
    {
        await Assert.That(PatientPhoto.ThumbnailKey("patients/p1/abc.png")).IsEqualTo("patients/p1/abc.thumb.jpg");
        await Assert.That(PatientPhoto.ThumbnailKey("patients/p1/abc.jpg")).IsEqualTo("patients/p1/abc.thumb.jpg");
        await Assert.That(PatientPhoto.ThumbnailKey("legacy-id")).IsEqualTo("legacy-id.thumb.jpg");
    }

    [Test]
    public async Task IsNotModified_OnlyWhenTheBrowserHoldsThisObject()
    {
        var etag = StoredObjectCaching.ETag("patients/p1/abc.jpg").ToString();

        // No copy yet: the caching headers are set and the body is to be sent.
        var first = new DefaultHttpContext();
        await Assert.That(StoredObjectCaching.IsNotModified(first, "patients/p1/abc.jpg")).IsFalse();
        await Assert.That(first.Response.Headers.ETag.ToString()).IsEqualTo(etag);
        await Assert.That(first.Response.Headers.CacheControl.ToString()).IsEqualTo("no-cache, private");

        await Assert.That(IsNotModified("patients/p1/abc.jpg", etag)).IsTrue();
        await Assert.That(IsNotModified("patients/p1/abc.jpg", $"W/{etag}")).IsTrue();
        await Assert.That(IsNotModified("patients/p1/abc.jpg", $"\"other\", {etag}")).IsTrue();
        // The photo was replaced (stored under a new key), or the copy is of the other rendition.
        await Assert.That(IsNotModified("patients/p1/def.jpg", etag)).IsFalse();
        await Assert.That(IsNotModified("patients/p1/abc.jpg", etag, variant: "thumb")).IsFalse();
        // The tag does not give the storage key away.
        await Assert.That(etag).DoesNotContain("abc");

        static bool IsNotModified(string key, string ifNoneMatch, string variant = "")
        {
            var context = new DefaultHttpContext();
            context.Request.Headers.IfNoneMatch = ifNoneMatch;
            return StoredObjectCaching.IsNotModified(context, key, variant);
        }
    }

    private static PatientPhoto.ValidatedPhoto Validated(byte[] bytes, string contentType) =>
        new(bytes, contentType, RgbImage.Decode(new MemoryStream(bytes)));

    /// <summary>A photo-like image: smooth colour gradients with fine noise, so it does not compress to nothing.</summary>
    private static byte[] Photo(int width, int height, SKEncodedImageFormat format, int quality = 90)
    {
        using var bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Opaque));
        var pixels = bitmap.GetPixelSpan();
        var random = new Random(7);
        for (var y = 0; y < height; y++)
        {
            for (var x = 0; x < width; x++)
            {
                var i = y * bitmap.RowBytes + x * 4;
                var noise = random.Next(-12, 13);
                pixels[i] = (byte)Math.Clamp(255 * x / width + noise, 0, 255);
                pixels[i + 1] = (byte)Math.Clamp(255 * y / height + noise, 0, 255);
                pixels[i + 2] = (byte)Math.Clamp(128 + noise, 0, 255);
                pixels[i + 3] = 255;
            }
        }

        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, quality);
        return data.ToArray();
    }
}

/// <summary>The photo endpoints against real storage.</summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class PatientPhotoTests(AppFixture fixture)
{
    [Test]
    public async Task Photo_IsNotSentAgainToABrowserThatHasIt_UntilItIsReplaced()
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        await PutPhotoAsync(client, patientId, SampleFiles.Png(), "image/png");

        // Act
        var first = await client.GetAsync($"/patients/{patientId}/photo");
        var again = await GetAsync(client, $"/patients/{patientId}/photo", first.Headers.ETag);
        await PutPhotoAsync(client, patientId, SampleFiles.Jpeg(), "image/jpeg");
        var afterReplacing = await GetAsync(client, $"/patients/{patientId}/photo", first.Headers.ETag);

        // Assert
        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.OK);
        // Cache-Control is not checked here: the tests re-validate the session on every request
        // (see AppFixture), and a response that renews the session cookie is always sent
        // no-store. PatientPhotoStorageTests covers the header itself.
        await Assert.That(first.Headers.ETag).IsNotNull();
        await Assert.That(await first.Content.ReadAsByteArrayAsync()).IsEquivalentTo(SampleFiles.Png());

        await Assert.That(again.StatusCode).IsEqualTo(HttpStatusCode.NotModified);
        await Assert.That((await again.Content.ReadAsByteArrayAsync()).Length).IsEqualTo(0);

        await Assert.That(afterReplacing.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterReplacing.Headers.ETag).IsNotEqualTo(first.Headers.ETag);
        await Assert.That(afterReplacing.Content.Headers.ContentType!.MediaType).IsEqualTo("image/jpeg");
    }

    [Test]
    public async Task Photo_NotModified_StillNeedsASession()
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        await PutPhotoAsync(client, patientId, SampleFiles.Png(), "image/png");
        var etag = (await client.GetAsync($"/patients/{patientId}/photo")).Headers.ETag;

        // Act
        var anonymous = await GetAsync(fixture.CreateApiClient(), $"/patients/{patientId}/photo", etag);

        // Assert
        await Assert.That(anonymous.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Thumbnail_IsASmallJpeg_WithItsOwnTag()
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        await PutPhotoAsync(client, patientId, LargePhoto(), "image/jpeg");

        // Act
        var photo = await client.GetAsync($"/patients/{patientId}/photo");
        var thumbnail = await client.GetAsync($"/patients/{patientId}/photo?size=thumb");
        var again = await GetAsync(client, $"/patients/{patientId}/photo?size=thumb", thumbnail.Headers.ETag);
        var withPhotoTag = await GetAsync(client, $"/patients/{patientId}/photo?size=thumb", photo.Headers.ETag);

        // Assert: the stored photo was scaled down, and the thumbnail is smaller still.
        var stored = RgbImage.Decode(await photo.Content.ReadAsStreamAsync());
        await Assert.That(Math.Max(stored.Width, stored.Height)).IsEqualTo(PatientPhoto.MaxDimension);

        await Assert.That(thumbnail.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(thumbnail.Content.Headers.ContentType!.MediaType).IsEqualTo("image/jpeg");
        var small = RgbImage.Decode(await thumbnail.Content.ReadAsStreamAsync());
        await Assert.That(Math.Max(small.Width, small.Height)).IsEqualTo(PatientPhoto.ThumbnailDimension);
        await Assert.That(thumbnail.Headers.ETag).IsNotEqualTo(photo.Headers.ETag);

        await Assert.That(again.StatusCode).IsEqualTo(HttpStatusCode.NotModified);
        await Assert.That(withPhotoTag.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task DeletingThePhoto_RemovesTheThumbnailToo()
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        await PutPhotoAsync(client, patientId, SampleFiles.Png(), "image/png");
        (await client.GetAsync($"/patients/{patientId}/photo?size=thumb")).EnsureSuccessStatusCode();

        // Act
        (await client.DeleteAsync($"/patients/{patientId}/photo")).EnsureSuccessStatusCode();
        var thumbnail = await client.GetAsync($"/patients/{patientId}/photo?size=thumb");

        // Assert
        await Assert.That(thumbnail.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    private static async Task PutPhotoAsync(HttpClient client, Guid patientId, byte[] bytes, string contentType)
    {
        using var content = new MultipartFormDataContent();
        content.Add(SampleFiles.Part(bytes, contentType), "image", "photo");
        (await client.PutAsync($"/patients/{patientId}/photo", content)).EnsureSuccessStatusCode();
    }

    private static Task<HttpResponseMessage> GetAsync(HttpClient client, string url, EntityTagHeaderValue? ifNoneMatch)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (ifNoneMatch is not null)
        {
            request.Headers.IfNoneMatch.Add(ifNoneMatch);
        }

        return client.SendAsync(request);
    }

    /// <summary>A 2000×1500 JPEG, larger than photos are stored.</summary>
    private static byte[] LargePhoto()
    {
        using var bitmap = new SKBitmap(2000, 1500);
        bitmap.Erase(new SKColor(200, 180, 160));
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Jpeg, 90);
        return data.ToArray();
    }
}
