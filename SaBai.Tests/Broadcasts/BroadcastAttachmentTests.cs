using System.Net.Http.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Broadcasts;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel("Broadcasts")]
public sealed class BroadcastAttachmentTests(AppFixture fixture)
{
    [Test]
    public async Task Upload_ListsWithTheBroadcast_AndDownloadsTheSameBytes()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateAsync(client);
        var png = SampleFiles.Png();
        using var form = new MultipartFormDataContent
        {
            { SampleFiles.Part(png, "image/png"), "files", "rash.png" },
            // The claimed type is ignored: the bytes say PDF.
            { SampleFiles.Part(SampleFiles.Pdf, "text/html"), "files", "roster.pdf" },
        };

        // Act
        var uploaded = await client.PostAsync($"/broadcasts/{id}/attachments", form);
        var attachments = await uploaded.Content.ReadFromJsonAsync<List<Attachment>>(ApiJson.Options);
        var published = await client.PostAsync($"/broadcasts/{id}/publish", null);
        var listed = await client.GetFromJsonAsync<List<Listed>>("/broadcasts?limit=200", ApiJson.Options);
        var image = await client.GetAsync($"/broadcasts/{id}/attachments/{attachments![0].Id}/content");
        var cached = new HttpRequestMessage(
            HttpMethod.Get,
            $"/broadcasts/{id}/attachments/{attachments[0].Id}/content"
        );
        cached.Headers.IfNoneMatch.Add(image.Headers.ETag!);
        var notModified = await client.SendAsync(cached);
        var wrongBroadcast = await client.GetAsync(
            $"/broadcasts/{ClinicSetup.MissingId}/attachments/{attachments[0].Id}/content"
        );

        // Assert
        await Assert.That(uploaded.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(published.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var row = listed!.Single(x => x.Id == id);
        await Assert.That(row.Attachments.Select(x => x.FileName)).IsEquivalentTo(new[] { "rash.png", "roster.pdf" });
        await Assert
            .That(row.Attachments.Select(x => x.ContentType))
            .IsEquivalentTo(new[] { "image/png", "application/pdf" });
        await Assert.That(row.Attachments[0].SizeBytes).IsEqualTo(png.Length);
        await Assert.That(image.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(image.Content.Headers.ContentType?.MediaType).IsEqualTo("image/png");
        await Assert.That(await image.Content.ReadAsByteArrayAsync()).IsEquivalentTo(png);
        await Assert.That(notModified.StatusCode).IsEqualTo(HttpStatusCode.NotModified);
        await Assert.That(wrongBroadcast.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Upload_RejectsWhatIsNotAnAllowedFile_AndStoresNothing()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateAsync(client);
        using var html = new MultipartFormDataContent
        {
            { SampleFiles.Part(SampleFiles.Png(), "image/png"), "files", "fine.png" },
            { SampleFiles.Part(SampleFiles.Html, "image/png"), "files", "page.png" },
        };
        using var none = new MultipartFormDataContent { { new StringContent("x"), "note" } };
        using var tooMany = new MultipartFormDataContent();
        for (var i = 0; i < 6; i++)
        {
            tooMany.Add(SampleFiles.Part(SampleFiles.Pdf, "application/pdf"), "files", $"{i}.pdf");
        }

        // Act
        var rejected = await client.PostAsync($"/broadcasts/{id}/attachments", html);
        var empty = await client.PostAsync($"/broadcasts/{id}/attachments", none);
        var overLimit = await client.PostAsync($"/broadcasts/{id}/attachments", tooMany);
        var listed = await client.GetFromJsonAsync<List<Listed>>("/broadcasts?limit=200", ApiJson.Options);

        // Assert
        await Assert.That(rejected.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(empty.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(overLimit.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(listed!.Single(x => x.Id == id).Attachments).IsEmpty();
    }

    [Test]
    public async Task Upload_OnlyBySender_AndOnlyBeforePublish()
    {
        // Arrange
        var sender = fixture.CreateApiClient();
        await sender.LoginAsync();
        var other = fixture.CreateApiClient();
        await other.LoginAsync(ClinicApi.DoctorEmail);
        var anonymous = fixture.CreateApiClient();
        var id = await CreateAsync(sender);

        // Act
        var byOther = await other.PostAsync($"/broadcasts/{id}/attachments", OnePdf());
        var byNobody = await anonymous.PostAsync($"/broadcasts/{id}/attachments", OnePdf());
        var unknown = await sender.PostAsync($"/broadcasts/{ClinicSetup.MissingId}/attachments", OnePdf());
        var bySender = await sender.PostAsync($"/broadcasts/{id}/attachments", OnePdf());
        var attachment = (await bySender.Content.ReadFromJsonAsync<List<Attachment>>(ApiJson.Options))![0];
        await sender.PostAsync($"/broadcasts/{id}/publish", null);
        var afterPublish = await sender.PostAsync($"/broadcasts/{id}/attachments", OnePdf());
        var readByOther = await other.GetAsync($"/broadcasts/{id}/attachments/{attachment.Id}/content");
        var readByNobody = await anonymous.GetAsync($"/broadcasts/{id}/attachments/{attachment.Id}/content");

        // Assert
        await Assert.That(byOther.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(byNobody.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
        await Assert.That(unknown.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(bySender.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(afterPublish.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(readByOther.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(readByNobody.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task DeletingTheBroadcast_RemovesItsAttachments()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateAsync(client);
        var uploaded = await client.PostAsync($"/broadcasts/{id}/attachments", OnePdf());
        var attachment = (await uploaded.Content.ReadFromJsonAsync<List<Attachment>>(ApiJson.Options))![0];

        // Act
        var deleted = await client.DeleteAsync($"/broadcasts/{id}");
        var content = await client.GetAsync($"/broadcasts/{id}/attachments/{attachment.Id}/content");

        // Assert
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(content.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    private static MultipartFormDataContent OnePdf() =>
        new() { { SampleFiles.Part(SampleFiles.Pdf, "application/pdf"), "files", "note.pdf" } };

    private static async Task<Guid> CreateAsync(HttpClient client)
    {
        var created = await client.PostAsJsonAsync(
            "/broadcasts",
            new { title = $"With files {ClinicSetup.Suffix()}", severity = "info" },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<Listed>(ApiJson.Options))!.Id;
    }

    private sealed record Attachment(Guid Id, string FileName, string ContentType, long SizeBytes);

    private sealed record Listed(Guid Id, List<Attachment>? Attachments)
    {
        public List<Attachment> Attachments { get; init; } = Attachments ?? [];
    }
}
