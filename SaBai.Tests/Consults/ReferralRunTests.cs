using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Consults;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class ReferralRunTests(AppFixture fixture)
{
    [Test]
    public async Task Create_List_Update_Delete_RoundTrip()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();

        var created = await client.PostAsJsonAsync("/referral-runs", new { date, time = "10:30" }, ApiJson.Options);
        var body = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(body, "id");
        var listed = await (await client.GetAsync("/referral-runs")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var updated = await client.PutAsJsonAsync(
            $"/referral-runs/{id}",
            new { id, date, time = "11:00", isAcceptingNewReferrals = false },
            ApiJson.Options
        );
        var updatedBody = await updated.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var deleted = await client.DeleteAsync($"/referral-runs/{id}");
        var again = await client.DeleteAsync($"/referral-runs/{id}");

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(body.GetProperty("date").GetString()).IsEqualTo(date);
        await Assert.That(body.GetProperty("time").GetString()).IsEqualTo("10:30:00");
        await Assert.That(body.GetProperty("isAcceptingNewReferrals").GetBoolean()).IsTrue();
        await Assert.That(listed!.Any(x => ClinicSetup.ReadGuid(x, "id") == id)).IsTrue();
        await Assert.That(updated.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(updatedBody.GetProperty("time").GetString()).IsEqualTo("11:00:00");
        await Assert.That(updatedBody.GetProperty("isAcceptingNewReferrals").GetBoolean()).IsFalse();
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(again.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task List_IsOrderedByDateThenTime()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        var late = await CreateRunAsync(client, date, "15:00");
        var early = await CreateRunAsync(client, date, "07:00");

        var listed = await (await client.GetAsync("/referral-runs")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var ids = listed!.Select(x => ClinicSetup.ReadGuid(x, "id")).ToList();

        await Assert.That(ids.IndexOf(early)).IsLessThan(ids.IndexOf(late));
    }

    [Test]
    public async Task Create_WithClientId_IsIdempotent()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        var id = Guid.CreateVersion7();

        var first = await client.PostAsJsonAsync("/referral-runs", new { id, date, time = "08:15" }, ApiJson.Options);
        var second = await client.PostAsJsonAsync("/referral-runs", new { id, date, time = "08:15" }, ApiJson.Options);
        var secondBody = await second.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(second.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(ClinicSetup.ReadGuid(secondBody, "id")).IsEqualTo(id);
    }

    [Test]
    public async Task Create_DuplicateDateAndTime_ReturnsConflict()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        await CreateRunAsync(client, date, "09:45");

        var duplicate = await client.PostAsJsonAsync("/referral-runs", new { date, time = "09:45" }, ApiJson.Options);

        await Assert.That(duplicate.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Create_PastDate_ReturnsBadRequest()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        var response = await client.PostAsJsonAsync("/referral-runs", new { date = "2020-01-01", time = "09:00" }, ApiJson.Options);
        var day = await client.PostAsJsonAsync("/referral-runs/days", new { date = "2020-01-01" }, ApiJson.Options);

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(day.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task CreateDay_AddsDefaultRuns_SkipsExisting_ThenConflicts()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        await CreateRunAsync(client, date, "09:00");

        var partial = await client.PostAsJsonAsync("/referral-runs/days", new { date }, ApiJson.Options);
        var partialBody = await partial.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var full = await client.PostAsJsonAsync("/referral-runs/days", new { date }, ApiJson.Options);
        var newDate = FutureDate();
        var fresh = await client.PostAsJsonAsync("/referral-runs/days", new { date = newDate }, ApiJson.Options);
        var freshBody = await fresh.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        await Assert.That(partial.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(partialBody!.Single().GetProperty("time").GetString()).IsEqualTo("13:00:00");
        await Assert.That(full.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(freshBody!.Select(x => x.GetProperty("time").GetString()).ToArray())
            .IsEquivalentTo(new[] { "09:00:00", "13:00:00" });
    }

    [Test]
    public async Task Update_UnknownRun_ReturnsNotFound()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = ClinicSetup.MissingId;

        var response = await client.PutAsJsonAsync(
            $"/referral-runs/{id}",
            new { id, date = FutureDate(), time = "09:00", isAcceptingNewReferrals = true },
            ApiJson.Options
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Update_ToTakenSlotOrPastDate_Fails()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        await CreateRunAsync(client, date, "09:00");
        var id = await CreateRunAsync(client, date, "13:00");

        var taken = await client.PutAsJsonAsync(
            $"/referral-runs/{id}",
            new { id, date, time = "09:00", isAcceptingNewReferrals = true },
            ApiJson.Options
        );
        var past = await client.PutAsJsonAsync(
            $"/referral-runs/{id}",
            new { id, date = "2020-01-01", time = "13:00", isAcceptingNewReferrals = true },
            ApiJson.Options
        );

        await Assert.That(taken.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(past.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Referral_CreateWithRun_ShowsRunEverywhere_AndBlocksRunDelete()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        var runId = await CreateRunAsync(client, date, "09:00");
        var consultId = await NewConsultAsync(client);

        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralRunId = runId },
            ApiJson.Options
        );
        var createdBody = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(createdBody, "id");
        var fetched = await (await client.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var byConsult = await (await client.GetAsync($"/consults/{consultId}/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var all = await (await client.GetAsync("/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var runs = await (await client.GetAsync("/referral-runs")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var deleted = await client.DeleteAsync($"/referral-runs/{runId}");

        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        foreach (var json in new[] { createdBody, fetched, byConsult!.Single(), all!.Single(x => ClinicSetup.ReadGuid(x, "id") == id) })
        {
            await Assert.That(ClinicSetup.ReadGuid(json, "referralRunId")).IsEqualTo(runId);
            await Assert.That(json.GetProperty("runDate").GetString()).IsEqualTo(date);
            await Assert.That(json.GetProperty("runTime").GetString()).IsEqualTo("09:00:00");
        }

        await Assert.That(runs!.Single(x => ClinicSetup.ReadGuid(x, "id") == runId).GetProperty("referralCount").GetInt32()).IsEqualTo(1);
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Referral_CreateWithoutRun_HasNullRun()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var created = await client.PostAsJsonAsync("/referrals", new { consultId, referredFor = "Diagnostic" }, ApiJson.Options);
        var body = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(body.GetProperty("referralRunId").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(body.GetProperty("runDate").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(body.GetProperty("runTime").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task Referral_CreateWithUnknownRun_ReturnsBadRequest()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var consultId = await NewConsultAsync(client);

        var response = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralRunId = ClinicSetup.MissingId },
            ApiJson.Options
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Referral_CreateOnRunNotAcceptingReferrals_ReturnsConflict()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var runId = await CreateRunAsync(client, FutureDate(), "09:00", accepting: false);
        var consultId = await NewConsultAsync(client);

        var response = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Diagnostic", referralRunId = runId },
            ApiJson.Options
        );
        var message = await response.Content.ReadAsStringAsync();

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(message).Contains("not accepting");
    }

    [Test]
    public async Task UpdateRun_SchedulesMovesAndUnschedules_AndChecksRun()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var date = FutureDate();
        var runA = await CreateRunAsync(client, date, "09:00");
        var runB = await CreateRunAsync(client, date, "13:00");
        var closed = await CreateRunAsync(client, date, "17:00", accepting: false);
        var consultId = await NewConsultAsync(client);
        var created = await client.PostAsJsonAsync("/referrals", new { consultId, referredFor = "Diagnostic" }, ApiJson.Options);
        var id = ClinicSetup.ReadGuid(await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        var scheduled = await client.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = runA }, ApiJson.Options);
        var scheduledBody = await scheduled.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var moved = await client.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = runB }, ApiJson.Options);
        var movedBody = await moved.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var toClosed = await client.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = closed }, ApiJson.Options);
        var unknown = await client.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = ClinicSetup.MissingId }, ApiJson.Options);
        var missing = await client.PatchAsJsonAsync($"/referrals/{ClinicSetup.MissingId}/run", new { id = ClinicSetup.MissingId, referralRunId = runA }, ApiJson.Options);
        var cleared = await client.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = (Guid?)null }, ApiJson.Options);
        var clearedBody = await cleared.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(ClinicSetup.ReadGuid(scheduledBody, "referralRunId")).IsEqualTo(runA);
        await Assert.That(ClinicSetup.ReadGuid(movedBody, "referralRunId")).IsEqualTo(runB);
        await Assert.That(movedBody.GetProperty("runTime").GetString()).IsEqualTo("13:00:00");
        await Assert.That(toClosed.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(unknown.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(missing.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(clearedBody.GetProperty("referralRunId").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task Roles_DoctorCanReadRunsButNotManageThem_RegistrationHasNoAccess()
    {
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var runId = await CreateRunAsync(admin, FutureDate(), "09:00");

        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);
        var registration = fixture.CreateApiClient();
        await registration.LoginAsync(ClinicApi.RegistrationEmail);

        var doctorList = await doctor.GetAsync("/referral-runs");
        var doctorCreate = await doctor.PostAsJsonAsync("/referral-runs", new { date = FutureDate(), time = "09:00" }, ApiJson.Options);
        var doctorDay = await doctor.PostAsJsonAsync("/referral-runs/days", new { date = FutureDate() }, ApiJson.Options);
        var doctorUpdate = await doctor.PutAsJsonAsync(
            $"/referral-runs/{runId}",
            new { id = runId, date = FutureDate(), time = "09:00", isAcceptingNewReferrals = false },
            ApiJson.Options
        );
        var doctorDelete = await doctor.DeleteAsync($"/referral-runs/{runId}");
        var registrationList = await registration.GetAsync("/referral-runs");
        var anonymous = await fixture.CreateApiClient().GetAsync("/referral-runs");

        await Assert.That(doctorList.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(doctorCreate.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorDay.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorUpdate.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorDelete.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(registrationList.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(anonymous.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    private static string FutureDate() =>
        DateOnly.FromDateTime(DateTime.UtcNow).AddDays(Random.Shared.Next(60, 200_000)).ToString("yyyy-MM-dd");

    private static async Task<Guid> CreateRunAsync(HttpClient client, string date, string time, bool accepting = true)
    {
        var response = await client.PostAsJsonAsync(
            "/referral-runs",
            new { date, time, isAcceptingNewReferrals = accepting },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
    }

    private static async Task<Guid> NewConsultAsync(HttpClient client)
    {
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"U{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Run {suffix}");
        return await ClinicSetup.CreateConsultAsync(client, visitId);
    }
}
