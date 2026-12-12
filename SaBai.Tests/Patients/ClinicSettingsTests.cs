using System.Net;
using System.Net.Http.Json;
using SaBai.Tests.Support;
using SettingsResponse = SaBai.API.Endpoints.ClinicSettings.Get.Response;

namespace SaBai.Tests.Patients;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel]
public sealed class ClinicSettingsTests(AppFixture fixture)
{
    [Test]
    public async Task FixedVillage_OverridesTheChosenVillageUntilTurnedOff()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var fixedVillage = await ClinicSamples.CreateVillageAsync(client, ClinicSamples.Code());
        var other = await ClinicSamples.CreateVillageAsync(client, ClinicSamples.Code());

        try
        {
            // Act
            var enabled = await client.PutAsJsonAsync(
                "/clinic-settings",
                new { fixedVillageEnabled = true, fixedVillageCodeId = fixedVillage.Id },
                ApiJson.Options
            );
            var forced = await ClinicSamples.RegisterAsync(
                client,
                other.Id,
                $"Fixed {ClinicSamples.Code()}"
            );
            var omitted = await client.PostAsJsonAsync(
                "/patients",
                new
                {
                    name = $"Omitted {ClinicSamples.Code()}",
                    gender = "Female",
                    dateOfBirth = new DateTimeOffset(1990, 5, 1, 0, 0, 0, TimeSpan.Zero),
                    drugAllergy = "None",
                },
                ApiJson.Options
            );
            var deleteFixed = await client.DeleteAsync($"/village-codes/{fixedVillage.Id}");

            var disabled = await client.PutAsJsonAsync(
                "/clinic-settings",
                new { fixedVillageEnabled = false },
                ApiJson.Options
            );
            var chosen = await ClinicSamples.RegisterAsync(
                client,
                other.Id,
                $"Chosen {ClinicSamples.Code()}"
            );
            var settings = await client.GetFromJsonAsync<SettingsResponse>(
                "/clinic-settings",
                ApiJson.Options
            );

            // Assert
            await Assert.That(enabled.StatusCode).IsEqualTo(HttpStatusCode.OK);
            await Assert.That(forced.VillageCodeId).IsEqualTo(fixedVillage.Id);
            await Assert.That(omitted.StatusCode).IsEqualTo(HttpStatusCode.Created);
            await Assert.That(deleteFixed.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
            await Assert.That(disabled.StatusCode).IsEqualTo(HttpStatusCode.OK);
            await Assert.That(chosen.VillageCodeId).IsEqualTo(other.Id);
            await Assert.That(settings!.FixedVillageEnabled).IsFalse();
            await Assert.That(settings.FixedVillageCodeId).IsEqualTo(fixedVillage.Id);
        }
        finally
        {
            await client.PutAsJsonAsync(
                "/clinic-settings",
                new { fixedVillageEnabled = false },
                ApiJson.Options
            );
        }
    }

    [Test]
    public async Task Enabling_WithoutAVillage_IsRejected()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.PutAsJsonAsync(
            "/clinic-settings",
            new { fixedVillageEnabled = true },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }
}
