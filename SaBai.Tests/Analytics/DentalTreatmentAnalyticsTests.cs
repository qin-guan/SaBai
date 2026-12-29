using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Analytics;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class DentalTreatmentAnalyticsTests(AppFixture fixture)
{
    [Test]
    public async Task TreatmentMarkedDone_IsCountedOnItsDate()
    {
        // Arrange: a date no other test treats anyone on, so the counts are this test's own.
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(admin, $"T{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, $"Treatment {suffix}");
        var saved = await admin.PutAsJsonAsync(
            $"/visits/{visitId}/dental",
            new { fluorideDone = true, fluorideDate = "2001-05-04", sealantDone = false },
            ApiJson.Options
        );
        saved.EnsureSuccessStatusCode();

        // Act
        var body = await admin.GetFromJsonAsync<JsonElement>(
            "/analytics/dental-treatments?from=2001-05-03&to=2001-05-04&utcOffsetMinutes=420",
            ApiJson.Options
        );

        // Assert
        var treatments = body.GetProperty("treatments").EnumerateArray().ToList();
        await Assert.That(treatments.Count).IsEqualTo(4);
        await Assert.That(treatments[0].GetProperty("given").GetInt32()).IsEqualTo(1);
        await Assert.That(treatments[0].GetProperty("patients").GetInt32()).IsEqualTo(1);
        await Assert.That(treatments[0].GetProperty("givenByDay")[1].GetInt32()).IsEqualTo(1);
        await Assert.That(treatments[1].GetProperty("given").GetInt32()).IsEqualTo(0);
        await Assert.That(body.GetProperty("patientsTreated").GetInt32()).IsEqualTo(1);
    }
}
