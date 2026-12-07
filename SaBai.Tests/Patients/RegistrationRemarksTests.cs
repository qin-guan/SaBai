using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Patients;

/// <summary>Registration remarks on a visit (upstream #522): captured on check-in, returned on every visit read.</summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class RegistrationRemarksTests(AppFixture fixture)
{
    private static object Registration(Guid villageId, string name, object? remarks, Guid? id = null, Guid? visitId = null) =>
        new
        {
            id,
            visitId,
            name,
            gender = "female",
            dateOfBirth = new DateTimeOffset(1991, 3, 4, 0, 0, 0, TimeSpan.Zero),
            drugAllergy = "None",
            villageCodeId = villageId,
            registrationRemarks = remarks,
        };

    private static async Task<JsonElement> ReadAsync(HttpClient client, string url) =>
        await client.GetFromJsonAsync<JsonElement>(url, ApiJson.Options);

    private static string? Remarks(JsonElement element) =>
        element.GetProperty("registrationRemarks").GetString();

    [Test]
    public async Task Register_StoresTrimmedRemarksOnTheFirstVisit_AndEveryVisitReadReturnsThem()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);

        var response = await client.PostAsJsonAsync(
            "/patients",
            Registration(village, $"Remarks {Guid.NewGuid():N}", "  Came with her aunt\nno card  "),
            ApiJson.Options
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var patientId = ClinicSetup.ReadGuid(body, "id");
        var visitId = ClinicSetup.ReadGuid(body, "visitId");
        const string expected = "Came with her aunt\nno card";

        var visit = await ReadAsync(client, $"/visits/{visitId}");
        var listed = await ReadAsync(client, $"/visits?patientId={patientId}");
        var byPatient = await ReadAsync(client, $"/patients/{patientId}/visits");
        var consult = await ReadAsync(client, $"/patient-consult?visitId={visitId}");
        var records = await ReadAsync(client, $"/patient-records?visitId={visitId}");

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(Remarks(body)).IsEqualTo(expected);
        await Assert.That(Remarks(visit)).IsEqualTo(expected);
        await Assert.That(Remarks(listed.GetProperty("visits").EnumerateArray().Single())).IsEqualTo(expected);
        await Assert.That(Remarks(byPatient.GetProperty("visits").EnumerateArray().Single())).IsEqualTo(expected);
        await Assert.That(Remarks(consult)).IsEqualTo(expected);
        await Assert.That(Remarks(records)).IsEqualTo(expected);
    }

    [Test]
    [Arguments(null)]
    [Arguments("")]
    [Arguments("   \n\t ")]
    public async Task Register_BlankRemarks_AreStoredAsNull(string? remarks)
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);

        var response = await client.PostAsJsonAsync(
            "/patients",
            Registration(village, $"Blank {Guid.NewGuid():N}", remarks),
            ApiJson.Options
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var visit = await ReadAsync(client, $"/visits/{ClinicSetup.ReadGuid(body, "visitId")}");

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(body.GetProperty("registrationRemarks").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(visit.GetProperty("registrationRemarks").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task Register_RemarksOverTheLimit_AreRejected_AndTheLimitItselfIsAccepted()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);

        var tooLong = await client.PostAsJsonAsync(
            "/patients",
            Registration(village, $"Long {Guid.NewGuid():N}", new string('x', 2001)),
            ApiJson.Options
        );
        // Trimmed length counts, so padding does not push a 2000-character remark over.
        var atLimit = await client.PostAsJsonAsync(
            "/patients",
            Registration(village, $"Limit {Guid.NewGuid():N}", $"  {new string('y', 2000)}  "),
            ApiJson.Options
        );

        await Assert.That(tooLong.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(await tooLong.Content.ReadAsStringAsync()).Contains("Registration remarks");
        await Assert.That(atLimit.StatusCode).IsEqualTo(HttpStatusCode.Created);
    }

    [Test]
    public async Task Register_Replay_ReturnsTheStoredRemarks_AndDoesNotChangeThem()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var id = Guid.CreateVersion7();
        var visitId = Guid.CreateVersion7();
        var name = $"Replay {Guid.NewGuid():N}";

        var first = await client.PostAsJsonAsync("/patients", Registration(village, name, "Original", id, visitId), ApiJson.Options);
        var replay = await client.PostAsJsonAsync("/patients", Registration(village, name, "Changed", id, visitId), ApiJson.Options);
        var replayBody = await replay.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var visit = await ReadAsync(client, $"/visits/{visitId}");

        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(replay.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(Remarks(replayBody)).IsEqualTo("Original");
        await Assert.That(Remarks(visit)).IsEqualTo("Original");
    }

    [Test]
    public async Task CreateVisit_ForAReturningPatient_StoresRemarksOnThatVisitOnly()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, firstVisitId) = await ClinicSetup.RegisterPatientAsync(client, village);

        var response = await client.PostAsJsonAsync(
            "/visits",
            new { patientId, villageCodeId = village, registrationRemarks = " Fever since Monday " },
            ApiJson.Options
        );
        var created = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var secondVisitId = ClinicSetup.ReadGuid(created, "id");
        var visits = (await ReadAsync(client, $"/patients/{patientId}/visits")).GetProperty("visits").EnumerateArray().ToList();
        var fetched = await ReadAsync(client, $"/visits/{secondVisitId}");
        var consult = await ReadAsync(client, $"/patient-consult?visitId={secondVisitId}");
        var firstChart = await ReadAsync(client, $"/patient-consult?visitId={firstVisitId}");

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(Remarks(created)).IsEqualTo("Fever since Monday");
        await Assert.That(Remarks(fetched)).IsEqualTo("Fever since Monday");
        await Assert.That(Remarks(consult)).IsEqualTo("Fever since Monday");
        await Assert.That(Remarks(visits.Single(x => ClinicSetup.ReadGuid(x, "id") == secondVisitId))).IsEqualTo("Fever since Monday");
        await Assert.That(visits.Single(x => ClinicSetup.ReadGuid(x, "id") == firstVisitId).GetProperty("registrationRemarks").ValueKind)
            .IsEqualTo(JsonValueKind.Null);
        await Assert.That(firstChart.GetProperty("registrationRemarks").ValueKind).IsEqualTo(JsonValueKind.Null);
    }

    [Test]
    public async Task CreateVisit_WithoutRemarks_OrBlank_HasNone()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, village);

        var omitted = await client.PostAsJsonAsync("/visits", new { patientId, villageCodeId = village }, ApiJson.Options);
        var blank = await client.PostAsJsonAsync("/visits", new { patientId, villageCodeId = village, registrationRemarks = "  " }, ApiJson.Options);

        foreach (var response in new[] { omitted, blank })
        {
            var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
            await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Created);
            await Assert.That(body.GetProperty("registrationRemarks").ValueKind).IsEqualTo(JsonValueKind.Null);
        }
    }

    [Test]
    public async Task CreateVisit_RemarksOverTheLimit_AreRejected()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, village);

        var response = await client.PostAsJsonAsync(
            "/visits",
            new { patientId, villageCodeId = village, registrationRemarks = new string('z', 2001) },
            ApiJson.Options
        );

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task CreateVisit_Replay_ReturnsTheExistingVisitAndKeepsItsRemarks()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, village);
        var id = Guid.CreateVersion7();

        var first = await client.PostAsJsonAsync("/visits", new { id, patientId, villageCodeId = village, registrationRemarks = "Original" }, ApiJson.Options);
        var replay = await client.PostAsJsonAsync("/visits", new { id, patientId, villageCodeId = village, registrationRemarks = "Changed" }, ApiJson.Options);
        var replayBody = await replay.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var fetched = await ReadAsync(client, $"/visits/{id}");

        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(replay.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(Remarks(replayBody)).IsEqualTo("Original");
        await Assert.That(Remarks(fetched)).IsEqualTo("Original");
    }

    [Test]
    public async Task UpdateVisit_ReturnsTheRemarks_AndLeavesThemAlone()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSetup.CreateVillageAsync(client);
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, village);
        var created = await (await client.PostAsJsonAsync("/visits", new { patientId, villageCodeId = village, registrationRemarks = "Keep me" }, ApiJson.Options))
            .Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(created, "id");

        var patched = await client.PatchAsJsonAsync($"/visits/{id}", new { status = "waiting" }, ApiJson.Options);
        var body = await patched.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        await Assert.That(patched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("status").GetString()).IsEqualTo("waiting");
        await Assert.That(Remarks(body)).IsEqualTo("Keep me");
    }
}
