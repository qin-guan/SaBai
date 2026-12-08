using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Caching;

/// <summary>
/// The large list reads are shared between requests in memory. A write through the API must
/// show up in the very next read, never after the cache expires.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class SharedReadCacheTests(AppFixture fixture)
{
    [Test]
    public async Task PatientLists_ShowWritesAtOnce()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);

        // Fill the cache, then change what it holds.
        await ListAsync(client, "/patients");
        await ListAsync(client, "/patients/with-latest-visit");
        var (patientId, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId);

        var listed = Row(await ListAsync(client, "/patients"), patientId);
        var worklist = Row(await ListAsync(client, "/patients/with-latest-visit"), patientId);
        await Assert.That(listed.HasValue).IsTrue();
        await Assert.That(worklist?.GetProperty("lastVisitId").GetGuid()).IsEqualTo(visitId);
        await Assert.That(worklist?.GetProperty("lastVisitJourney").GetProperty("consult").GetBoolean())
            .IsFalse();

        // A patient edit, a new tag and a consult on the visit (another table) all show up.
        var rename = $"Renamed {ClinicSetup.Suffix()}";
        var tag = $"Cached-{ClinicSetup.Suffix()}";
        (
            await client.PatchAsJsonAsync(
                $"/patients/{patientId}",
                new { name = rename, tags = new[] { tag } },
                ApiJson.Options
            )
        ).EnsureSuccessStatusCode();
        await ClinicSetup.CreateConsultAsync(client, visitId);

        listed = Row(await ListAsync(client, "/patients"), patientId);
        worklist = Row(await ListAsync(client, "/patients/with-latest-visit"), patientId);
        await Assert.That(listed?.GetProperty("name").GetString()).IsEqualTo(rename);
        await Assert.That(worklist?.GetProperty("name").GetString()).IsEqualTo(rename);
        await Assert.That(worklist?.GetProperty("lastVisitJourney").GetProperty("consult").GetBoolean())
            .IsTrue();
        var tags = await client.GetFromJsonAsync<JsonElement>("/tags", ApiJson.Options);
        await Assert.That(tags.GetProperty("tags").EnumerateArray().Select(x => x.GetString()))
            .Contains(tag);
    }

    [Test]
    public async Task VillageCodes_ShowWritesAtOnce()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        await client.GetFromJsonAsync<JsonElement>("/village-codes", ApiJson.Options);

        var villageId = await ClinicSetup.CreateVillageAsync(client);
        await Assert.That(await VillageIdsAsync(client, "/village-codes")).Contains(villageId);

        (
            await client.PatchAsJsonAsync(
                $"/village-codes/{villageId}",
                new { isVisible = false },
                ApiJson.Options
            )
        ).EnsureSuccessStatusCode();
        await Assert.That(await VillageIdsAsync(client, "/village-codes")).DoesNotContain(villageId);
        await Assert.That(await VillageIdsAsync(client, "/village-codes?includeHidden=true"))
            .Contains(villageId);
    }

    [Test]
    public async Task PatientPhoto_ReplacedPhoto_IsServedInsteadOfTheCachedOne()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);

        var png = SampleFiles.Png();
        await PutPhotoAsync(client, patientId, png, "image/png", "photo.png");
        // The second read comes from memory and must be the same bytes.
        await Assert.That(await client.GetByteArrayAsync($"/patients/{patientId}/photo")).IsEquivalentTo(png);
        await Assert.That(await client.GetByteArrayAsync($"/patients/{patientId}/photo")).IsEquivalentTo(png);

        var jpeg = SampleFiles.Jpeg();
        await PutPhotoAsync(client, patientId, jpeg, "image/jpeg", "photo.jpg");
        await Assert.That(await client.GetByteArrayAsync($"/patients/{patientId}/photo")).IsEquivalentTo(jpeg);

        (await client.DeleteAsync($"/patients/{patientId}/photo")).EnsureSuccessStatusCode();
        var gone = await client.GetAsync($"/patients/{patientId}/photo");
        await Assert.That(gone.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    private static async Task<JsonElement> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<JsonElement>(path, ApiJson.Options)).GetProperty("patients");

    private static JsonElement? Row(JsonElement patients, Guid id) =>
        patients.EnumerateArray().Cast<JsonElement?>().SingleOrDefault(x => x!.Value.GetProperty("id").GetGuid() == id);

    private static async Task<List<Guid>> VillageIdsAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<JsonElement>(path, ApiJson.Options))
            .GetProperty("villageCodes")
            .EnumerateArray()
            .Select(x => x.GetProperty("id").GetGuid())
            .ToList();

    private static async Task PutPhotoAsync(
        HttpClient client,
        Guid patientId,
        byte[] bytes,
        string contentType,
        string fileName
    )
    {
        using var content = new MultipartFormDataContent();
        content.Add(SampleFiles.Part(bytes, contentType), "image", fileName);
        (await client.PutAsync($"/patients/{patientId}/photo", content)).EnsureSuccessStatusCode();
    }
}
