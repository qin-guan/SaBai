using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Consults;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class ReferralSummaryTests(AppFixture fixture)
{
    [Test]
    public async Task CreateReferral_TrimsSummary_AndEveryReadReturnsIt()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralSummary = "  Chest X-ray  " },
            ApiJson.Options
        );
        var createdBody = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(createdBody, "id");

        var fetched = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var byConsult = await (await client.GetAsync($"/consults/{consultId}/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var all = await (await client.GetAsync("/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var stated = await client.PatchAsJsonAsync($"/referrals/{id}/state", new { id, referralState = "Seen" }, ApiJson.Options);
        var statedBody = await stated.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var booth = await client.PatchAsJsonAsync($"/referrals/{id}/booth", new { id, remarksAtBooth = "x" }, ApiJson.Options);
        var boothBody = await booth.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(createdBody.GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(fetched.GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(byConsult!.Single().GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(all!.Single(x => ClinicSetup.ReadGuid(x, "id") == id).GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(statedBody.GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(boothBody.GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
    }

    [Test]
    public async Task CreateReferral_BlankSummary_IsStoredAsNull()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralSummary = "   " },
            ApiJson.Options
        );
        var body = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(body.GetProperty("referralSummary").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task CreateReferral_SummaryOver255_ReturnsBadRequest()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var ok = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralSummary = new string('a', 255) },
            ApiJson.Options
        );
        var tooLong = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralSummary = new string('a', 256) },
            ApiJson.Options
        );

        await Assert.That(ok.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(tooLong.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task CreateConsult_StoresTrimmedSummary_AndUpdateCanChangeAndClearIt()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"S{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Summary {suffix}");

        var created = await client.PostAsJsonAsync(
            "/consults",
            new
            {
                visitId,
                referredFor = "Diagnostic",
                referralSummary = "  Blood panel ",
                referralNotes = "fasting",
                diagnoses = new[] { new { details = "cough", category = "Respiratory" } },
            },
            ApiJson.Options
        );
        var body = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(body, "id");
        var listed = await (await client.GetAsync($"/visits/{visitId}/consults")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var changed = await client.PatchAsJsonAsync($"/consults/{id}", new { id, referralSummary = "Ultrasound" }, ApiJson.Options);
        var changedBody = await changed.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var cleared = await client.PatchAsJsonAsync($"/consults/{id}", new { id, referralSummary = "" }, ApiJson.Options);
        var clearedBody = await cleared.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var tooLong = await client.PatchAsJsonAsync($"/consults/{id}", new { id, referralSummary = new string('a', 256) }, ApiJson.Options);
        var createdTooLong = await client.PostAsJsonAsync(
            "/consults",
            new
            {
                visitId,
                referralSummary = new string('a', 256),
                diagnoses = new[] { new { details = "cough" } },
            },
            ApiJson.Options
        );

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(body.GetProperty("referralSummary").GetString()).IsEqualTo("Blood panel");
        await Assert.That(listed!.Single().GetProperty("referralSummary").GetString()).IsEqualTo("Blood panel");
        await Assert.That(changedBody.GetProperty("referralSummary").GetString()).IsEqualTo("Ultrasound");
        await Assert.That(clearedBody.GetProperty("referralSummary").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(tooLong.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(createdTooLong.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task UpdateConsultSummary_AlsoUpdatesItsReferrals()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);
        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralSummary = "Chest X-ray" },
            ApiJson.Options
        );
        var id = ClinicSetup.ReadGuid(await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        var changed = await client.PatchAsJsonAsync($"/consults/{consultId}", new { referralSummary = "  Abdominal ultrasound " }, ApiJson.Options);
        var afterChange = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var untouched = await client.PatchAsJsonAsync($"/consults/{consultId}", new { consultation = "other text" }, ApiJson.Options);
        var afterUntouched = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var cleared = await client.PatchAsJsonAsync($"/consults/{consultId}", new { referralSummary = "   " }, ApiJson.Options);
        var afterClear = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(changed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterChange.GetProperty("referralSummary").GetString()).IsEqualTo("Abdominal ultrasound");
        await Assert.That(untouched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterUntouched.GetProperty("referralSummary").GetString()).IsEqualTo("Abdominal ultrasound");
        await Assert.That(cleared.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterClear.GetProperty("referralSummary").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task UpdateConsultNotes_AlsoUpdatesItsReferrals()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);
        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralNotes = "Needs ECG" },
            ApiJson.Options
        );
        var id = ClinicSetup.ReadGuid(await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        var changed = await client.PatchAsJsonAsync(
            $"/consults/{consultId}",
            new { referralNotes = "  Fasting bloods tomorrow " },
            ApiJson.Options
        );
        var afterChange = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(
            ApiJson.Options
        );
        var consultAfter = await (await client.GetAsync($"/consults/{consultId}")).Content.ReadFromJsonAsync<JsonElement>(
            ApiJson.Options
        );
        var untouched = await client.PatchAsJsonAsync(
            $"/consults/{consultId}",
            new { consultation = "other text" },
            ApiJson.Options
        );
        var afterUntouched = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(
            ApiJson.Options
        );
        var cleared = await client.PatchAsJsonAsync($"/consults/{consultId}", new { referralNotes = "   " }, ApiJson.Options);
        var afterClear = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(
            ApiJson.Options
        );

        await Assert.That(changed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterChange.GetProperty("referralNotes").GetString()).IsEqualTo("Fasting bloods tomorrow");
        await Assert.That(consultAfter.GetProperty("referralNotes").GetString()).IsEqualTo("Fasting bloods tomorrow");
        await Assert.That(untouched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterUntouched.GetProperty("referralNotes").GetString()).IsEqualTo("Fasting bloods tomorrow");
        await Assert.That(cleared.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterClear.GetProperty("referralNotes").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task CreateReferral_ForConsultSavedAsNotReferred_RecordsItOnTheConsult()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Chronic", referralSummary = " Diabetes review ", referralNotes = "HbA1c" },
            ApiJson.Options
        );
        var consult = await (await client.GetAsync($"/consults/{consultId}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(consult.GetProperty("referredFor").GetString()).IsEqualTo("Chronic");
        await Assert.That(consult.GetProperty("referralSummary").GetString()).IsEqualTo("Diabetes review");
        await Assert.That(consult.GetProperty("referralNotes").GetString()).IsEqualTo("HbA1c");
    }

    [Test]
    public async Task CreateReferral_ForConsultAlreadyReferred_KeepsTheConsultsOwnReferral()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"K{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Keep {suffix}");
        var consultCreated = await client.PostAsJsonAsync(
            "/consults",
            new
            {
                visitId,
                referredFor = "Diagnostic",
                referralSummary = "Chest X-ray",
                diagnoses = new[] { new { details = "cough", category = "Respiratory" } },
            },
            ApiJson.Options
        );
        var consultId = ClinicSetup.ReadGuid(
            await consultCreated.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options),
            "id"
        );

        var second = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Acute", referralSummary = "Wound care" },
            ApiJson.Options
        );
        var consult = await (await client.GetAsync($"/consults/{consultId}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var byConsult = await (await client.GetAsync($"/consults/{consultId}/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        await Assert.That(second.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(consult.GetProperty("referredFor").GetString()).IsEqualTo("Diagnostic");
        await Assert.That(consult.GetProperty("referralSummary").GetString()).IsEqualTo("Chest X-ray");
        await Assert.That(byConsult!.Select(x => x.GetProperty("referredFor").GetString())).Contains("Acute");
    }

    [Test]
    public async Task ConsultReads_IncludeIsEditLocked()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"L{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Lock {suffix}");
        var consultId = await ClinicSetup.CreateConsultAsync(client, visitId);

        var fetched = await (await client.GetAsync($"/consults/{consultId}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var listed = await (await client.GetAsync($"/visits/{visitId}/consults")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        await Assert.That(fetched.GetProperty("isEditLocked").GetBoolean()).IsFalse();
        await Assert.That(listed!.Single().GetProperty("isEditLocked").GetBoolean()).IsFalse();
    }

    private static async Task<Guid> NewConsultAsync(HttpClient client)
    {
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"R{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Summary {suffix}");
        return await ClinicSetup.CreateConsultAsync(client, visitId);
    }
}
