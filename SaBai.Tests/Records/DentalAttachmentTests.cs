using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Records;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class DentalAttachmentTests(AppFixture fixture)
{
    [Test]
    public async Task Add_List_Remove_RoundTrip_KeepsTheFile()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (patientId, visitId) = await RegisterAsync(client);
        await SaveDentalAsync(client, visitId);
        var first = await UploadAsync(client, patientId);
        var second = await UploadAsync(client, patientId);

        var added = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = first }, ApiJson.Options);
        var addedBody = await added.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        (await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = second }, ApiJson.Options)).EnsureSuccessStatusCode();
        var listed = await client.GetAsync($"/visits/{visitId}/dental/attachments");
        var items = await listed.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var removed = await client.DeleteAsync($"/visits/{visitId}/dental/attachments/{first}");
        var afterRemove = await (await client.GetAsync($"/visits/{visitId}/dental/attachments"))
            .Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var fileStillThere = await client.GetAsync($"/files/{first}/content");
        var removedAgain = await client.DeleteAsync($"/visits/{visitId}/dental/attachments/{first}");

        await Assert.That(added.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(ClinicSetup.ReadGuid(addedBody, "fileId")).IsEqualTo(first);
        await Assert.That(addedBody.GetProperty("contentType").GetString()).IsEqualTo("image/png");
        await Assert.That(addedBody.GetProperty("sizeBytes").GetInt64()).IsEqualTo(8);
        await Assert.That(addedBody.GetProperty("fileName").GetString()).EndsWith(".png");
        await Assert.That(listed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(items!.Count).IsEqualTo(2);
        await Assert.That(removed.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(afterRemove!.Single().GetProperty("fileId").GetGuid()).IsEqualTo(second);
        await Assert.That(fileStillThere.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(removedAgain.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Add_SameFileTwice_ReturnsExistingAttachment()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (patientId, visitId) = await RegisterAsync(client);
        await SaveDentalAsync(client, visitId);
        var fileId = await UploadAsync(client, patientId);

        var first = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId }, ApiJson.Options);
        var second = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId }, ApiJson.Options);
        var listed = await (await client.GetAsync($"/visits/{visitId}/dental/attachments"))
            .Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(second.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(listed!.Count).IsEqualTo(1);
    }

    [Test]
    public async Task Add_UnknownFile_ReturnsBadRequest()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (_, visitId) = await RegisterAsync(client);
        await SaveDentalAsync(client, visitId);

        var response = await client.PostAsJsonAsync(
            $"/visits/{visitId}/dental/attachments",
            new { fileId = ClinicSetup.MissingId },
            ApiJson.Options
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Add_FileOfAnotherPatient_ReturnsBadRequest()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (_, visitId) = await RegisterAsync(client);
        var (otherPatientId, _) = await RegisterAsync(client);
        await SaveDentalAsync(client, visitId);
        var fileId = await UploadAsync(client, otherPatientId);

        var response = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId }, ApiJson.Options);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Add_SoftDeletedFile_ReturnsBadRequest_AndDeletingLaterHidesIt()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (patientId, visitId) = await RegisterAsync(client);
        await SaveDentalAsync(client, visitId);
        var deletedFirst = await UploadAsync(client, patientId);
        (await client.DeleteAsync($"/files/{deletedFirst}")).EnsureSuccessStatusCode();
        var deletedLater = await UploadAsync(client, patientId);
        (await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = deletedLater }, ApiJson.Options)).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/files/{deletedLater}")).EnsureSuccessStatusCode();

        var response = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = deletedFirst }, ApiJson.Options);
        var listed = await (await client.GetAsync($"/visits/{visitId}/dental/attachments"))
            .Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(listed!.Count).IsEqualTo(0);
    }

    [Test]
    public async Task UnknownVisitOrNoDentalConsult_ReturnsNotFound()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var (patientId, visitId) = await RegisterAsync(client);
        var fileId = await UploadAsync(client, patientId);

        var addUnknownVisit = await client.PostAsJsonAsync(
            $"/visits/{ClinicSetup.MissingId}/dental/attachments",
            new { fileId },
            ApiJson.Options
        );
        var addNoConsult = await client.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId }, ApiJson.Options);
        var listNoConsult = await client.GetAsync($"/visits/{visitId}/dental/attachments");
        var removeNoConsult = await client.DeleteAsync($"/visits/{visitId}/dental/attachments/{fileId}");

        await Assert.That(addUnknownVisit.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(addNoConsult.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(listNoConsult.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(removeNoConsult.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Roles_DoctorReadsAttachmentsButOnlyDentalWorkChangesThem()
    {
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var (patientId, visitId) = await RegisterAsync(admin);
        await SaveDentalAsync(admin, visitId);
        var fileId = await UploadAsync(admin, patientId);

        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);

        var list = await doctor.GetAsync($"/visits/{visitId}/dental/attachments");
        var add = await doctor.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId }, ApiJson.Options);
        var remove = await doctor.DeleteAsync($"/visits/{visitId}/dental/attachments/{fileId}");
        var anonymous = await fixture.CreateApiClient().GetAsync($"/visits/{visitId}/dental/attachments");

        await Assert.That(list.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(add.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(remove.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(anonymous.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    private static async Task SaveDentalAsync(HttpClient client, Guid visitId)
    {
        var response = await client.PutAsJsonAsync($"/visits/{visitId}/dental", new { chiefComplaint = "Pain" }, ApiJson.Options);
        response.EnsureSuccessStatusCode();
    }

    private static async Task<Guid> UploadAsync(HttpClient client, Guid patientId)
    {
        using var content = new MultipartFormDataContent();
        content.Add(new StringContent(patientId.ToString()), "patientId");
        var bytes = new ByteArrayContent([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        bytes.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        content.Add(bytes, "files", $"dental-{ClinicSetup.Suffix()}.png");
        content.Add(new StringContent("dental attachment"), "descriptions");

        var response = await client.PostAsync("/files", content);
        response.EnsureSuccessStatusCode();
        var created = await response.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        return created![0].GetProperty("id").GetGuid();
    }

    private static async Task<(Guid PatientId, Guid VisitId)> RegisterAsync(HttpClient client)
    {
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"A{suffix}");
        return await ClinicSetup.RegisterPatientAsync(client, villageId, $"Attach {suffix}");
    }
}
