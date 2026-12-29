using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Auth;

/// <summary>Owner decision: doctors can read all clinical and operational data (writes stay with their own roles).</summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class DoctorReadAccessTests(AppFixture fixture)
{
    [Test]
    public async Task Doctor_CanReadPuberty_ByVitalsAndById()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(admin, $"D{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, $"Doctor read {suffix}");
        var vitals = await admin.PostAsJsonAsync("/vitals", new { visitId, temperature = 36.5m }, ApiJson.Options);
        vitals.EnsureSuccessStatusCode();
        var vitalsId = ClinicSetup.ReadGuid(await vitals.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        var puberty = await admin.PostAsJsonAsync(
            "/puberty",
            new { vitalsId, menarche = true, menarcheAge = 12 },
            ApiJson.Options
        );
        puberty.EnsureSuccessStatusCode();
        var pubertyId = ClinicSetup.ReadGuid(await puberty.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        var child = await admin.PostAsJsonAsync("/child-vitals", new { vitalsId, heart = "normal", pallor = false }, ApiJson.Options);
        child.EnsureSuccessStatusCode();
        var childId = ClinicSetup.ReadGuid(await child.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        // Act
        var byVitals = await doctor.GetAsync($"/vitals/{vitalsId}/puberty");
        var body = await byVitals.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var byId = await doctor.GetAsync($"/puberty/{pubertyId}");
        var childById = await doctor.GetAsync($"/child-vitals/{childId}");
        var vitalsById = await doctor.GetAsync($"/vitals/{vitalsId}");
        var vitalsByPatient = await doctor.GetAsync($"/visits/{visitId}/vitals");

        // Assert
        await Assert.That(byVitals.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("menarcheAge").GetInt32()).IsEqualTo(12);
        await Assert.That(byId.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(childById.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(vitalsById.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(vitalsByPatient.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Doctor_CanReadEveryClinicalAndOperationalArea()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(admin, $"R{suffix}");
        var (patientId, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, $"Doctor areas {suffix}");
        var missing = ClinicSetup.MissingId;
        string[] urls =
        [
            $"/patients/{patientId}/vitals",
            $"/patients/{patientId}/eyesight",
            $"/visits/{visitId}/eyesight",
            $"/visits/{visitId}/dental",
            $"/visits/{visitId}/dental/attachments",
            $"/visits/{visitId}/dental/referrals",
            "/medication-ingredients",
            "/medication-brands",
            "/medication-brands/with-ingredient",
            "/medication-stock",
            "/medication-stock/with-brand",
            "/medication-stock/by-ingredient",
            "/pharmacy-orders",
            "/orders",
            "/medication-history",
            "/referral-partners",
            "/referral-runs",
            "/referrals",
            "/pn-ledger",
            "/tags",
            "/broadcasts",
            "/village-codes",
            "/files",
            "/analytics/daily",
            "/analytics/dental-treatments",
            "/analytics/medications",
            "/patients",
            $"/patients/{patientId}",
            $"/patients/{patientId}/visits",
            "/visits",
            $"/visits/{visitId}",
            $"/glasses?visitId={visitId}",
            $"/vision?visitId={visitId}",
        ];
        string[] byMissingId =
        [
            $"/eyesight/{missing}",
            $"/glasses/{missing}",
            $"/referral-partners/{missing}",
            $"/medication-stock/{missing}/changes",
            $"/orders/{missing}/allocation-options",
            $"/puberty/{missing}",
            $"/child-vitals/{missing}",
            $"/vitals/{missing}",
        ];

        // Act + Assert: authorization is decided before the record is looked up, so a record that is not
        // there (no eyesight saved yet, a missing id) is 404 or an empty answer, never 401, 403 or a 5xx.
        foreach (var url in urls.Concat(byMissingId))
        {
            var response = await doctor.GetAsync(url);
            var status = (int)response.StatusCode;
            await Assert.That(status is not (401 or 403) and < 500).IsTrue().Because($"{url} answered {response.StatusCode}");
        }
    }

    [Test]
    public async Task Doctor_StillCannotWriteOtherRolesRecords_OrReadAdministrativeData()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(admin, $"W{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, $"Doctor writes {suffix}");

        // Act
        var vitals = await doctor.PostAsJsonAsync("/vitals", new { visitId, temperature = 36.5m }, ApiJson.Options);
        var dental = await doctor.PutAsJsonAsync($"/visits/{visitId}/dental", new { chiefComplaint = "x" }, ApiJson.Options);
        var ingredient = await doctor.PostAsJsonAsync(
            "/medication-ingredients",
            new { name = $"nope {suffix}", unitOfMeasurement = "tablets", fallBelow = 1 },
            ApiJson.Options
        );
        var partner = await doctor.PostAsJsonAsync("/referral-partners", new { name = $"nope {suffix}" }, ApiJson.Options);
        var audit = await doctor.GetAsync("/audit-logs");
        var roles = await doctor.GetAsync("/auth/roles");
        var users = await doctor.GetAsync("/auth/users");
        var deleted = await doctor.GetAsync("/patients/deleted");

        // Assert
        await Assert.That(vitals.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(dental.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(ingredient.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(partner.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(audit.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(roles.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(users.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }
}
