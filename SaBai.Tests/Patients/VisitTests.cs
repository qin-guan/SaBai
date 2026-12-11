using System.Net;
using System.Net.Http.Json;
using SaBai.API.Domain;
using SaBai.Tests.Support;
using CreatePatientResponse = SaBai.API.Endpoints.Patients.Create.Post.Response;
using HasRecentVisitResponse = SaBai.API.Endpoints.Visits.HasRecent.Get.Response;
using PatientVisitsResponse = SaBai.API.Endpoints.Patients.Visits.Get.Response;
using VisitListResponse = SaBai.API.Endpoints.Visits.List.Get.Response;
using WithLatestVisitResponse = SaBai.API.Endpoints.Patients.WithLatestVisit.Get.Response;

namespace SaBai.Tests.Patients;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class VisitTests(AppFixture fixture)
{
    [Test]
    public async Task List_IncludesVillage()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(
            client,
            code,
            colorHex: "#778899",
            name: $"Seen {code}"
        );
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, $"Visited {code}");

        // Act
        var listed = await client.GetFromJsonAsync<VisitListResponse>(
            $"/visits?patientId={patient.Id}",
            ApiJson.Options
        );
        var byPatient = await client.GetFromJsonAsync<PatientVisitsResponse>(
            $"/patients/{patient.Id}/visits",
            ApiJson.Options
        );
        var visit = listed!.Visits.Single(x => x.Id == patient.VisitId);
        var nested = byPatient!.Visits.Single(x => x.Id == patient.VisitId);

        // Assert
        await Assert.That(visit.PatientName).IsEqualTo(patient.Name);
        await Assert.That(visit.VillageCode).IsEqualTo(code);
        await Assert.That(visit.VillageName).IsEqualTo(village.Name);
        await Assert.That(visit.VillageColorHex).IsEqualTo("#778899");
        await Assert.That(visit.Status).IsEqualTo(Visit.StartedStatus);
        await Assert.That(nested.VillageCode).IsEqualTo(code);
        await Assert.That(nested.VillageName).IsEqualTo(village.Name);
        await Assert.That(nested.VillageColorHex).IsEqualTo("#778899");
    }

    [Test]
    public async Task Abandoned_VisitIsFlaggedInJourney_AndCannotBeResumed()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, $"Left {code}");

        // Act
        var abandoned = await client.PatchAsJsonAsync(
            $"/visits/{patient.VisitId}",
            new { status = "abandoned" },
            ApiJson.Options
        );
        var reopened = await client.PatchAsJsonAsync(
            $"/visits/{patient.VisitId}",
            new { status = Visit.StartedStatus },
            ApiJson.Options
        );
        var recorded = await client.PostAsJsonAsync(
            "/vitals",
            new { visitId = patient.VisitId },
            ApiJson.Options
        );
        var latest = await client.GetFromJsonAsync<WithLatestVisitResponse>(
            "/patients/with-latest-visit",
            ApiJson.Options
        );
        var row = latest!.Patients.Single(x => x.Id == patient.Id);

        // Assert
        await Assert.That(abandoned.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(reopened.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(recorded.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(row.LastVisitJourney!.Abandoned).IsTrue();
    }

    [Test]
    public async Task Visits_IncludeJourney()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(
            client,
            village.Id,
            $"Journey {code}",
            withVitals: true
        );

        // Act
        var byPatient = await client.GetFromJsonAsync<PatientVisitsResponse>(
            $"/patients/{patient.Id}/visits",
            ApiJson.Options
        );
        var latest = await client.GetFromJsonAsync<WithLatestVisitResponse>(
            "/patients/with-latest-visit",
            ApiJson.Options
        );
        var journey = byPatient!.Visits.Single(x => x.Id == patient.VisitId).Journey;
        var row = latest!.Patients.Single(x => x.Id == patient.Id);

        // Assert
        await Assert.That(journey.Vitals).IsTrue();
        await Assert.That(journey.VitalsAt).IsNotNull();
        await Assert.That(journey.Vision).IsFalse();
        await Assert.That(journey.Consult).IsFalse();
        await Assert.That(journey.Dental).IsFalse();
        await Assert.That(journey.PharmacyOrders).IsEqualTo(0);
        await Assert.That(row.LastVisitJourney).IsEqualTo(journey);
    }

    [Test]
    public async Task EmptyVitalsFromRegistration_StayInVitalsQueue_UntilMeasured()
    {
        // Arrange: registering a child with child-health or puberty answers opens an empty vitals record for them.
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var registered = await client.PostAsJsonAsync(
            "/patients",
            new
            {
                name = $"Child {code}",
                contactNo = "012345678",
                gender = Gender.Female,
                dateOfBirth = DateTimeOffset.UtcNow.AddYears(-10),
                drugAllergy = "None",
                hasPoorCard = false,
                hasBS2Card = false,
                hasSabaiCard = false,
                toGetReport = false,
                villageCodeId = village.Id,
                vitals = new { },
            },
            ApiJson.Options
        );
        registered.EnsureSuccessStatusCode();
        var patient = (await registered.Content.ReadFromJsonAsync<CreatePatientResponse>(ApiJson.Options))!;

        // Act
        var before = await client.GetFromJsonAsync<WithLatestVisitResponse>(
            "/patients/with-latest-visit",
            ApiJson.Options
        );
        var measured = await client.PatchAsJsonAsync(
            $"/visits/{patient.VisitId}/vitals",
            new { height = 130m, weight = 28m },
            ApiJson.Options
        );
        var after = await client.GetFromJsonAsync<WithLatestVisitResponse>(
            "/patients/with-latest-visit",
            ApiJson.Options
        );
        var waiting = before!.Patients.Single(x => x.Id == patient.Id).LastVisitJourney!;
        var taken = after!.Patients.Single(x => x.Id == patient.Id).LastVisitJourney!;

        // Assert
        await Assert.That(patient.VitalsId).IsNotNull();
        await Assert.That(waiting.Vitals).IsFalse();
        await Assert.That(waiting.VitalsAt).IsNull();
        await Assert.That(measured.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(taken.Vitals).IsTrue();
        await Assert.That(taken.VitalsAt).IsNotNull();
    }

    [Test]
    public async Task Delete_WithoutConsult_ReturnsNoContent()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(
            client,
            village.Id,
            $"Closable {code}",
            withVitals: true
        );

        // Act
        var deleted = await client.DeleteAsync($"/visits/{patient.VisitId}");
        var missing = await client.GetAsync($"/visits/{patient.VisitId}");

        // Assert
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(missing.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task HasRecent_AfterRegistration_ReturnsVisitDate()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, $"Repeat {code}");

        // Act
        var recent = await client.GetFromJsonAsync<HasRecentVisitResponse>(
            $"/visits/recent?patientId={patient.Id}",
            ApiJson.Options
        );

        // Assert
        await Assert.That(recent!.HasRecentVisit).IsTrue();
        await Assert.That(recent.ExistingVisitDate).IsNotNull();
    }

    [Test]
    public async Task HasRecent_WithoutVisit_ReturnsFalse()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, $"Fresh {code}");
        (await client.DeleteAsync($"/visits/{patient.VisitId}")).EnsureSuccessStatusCode();

        // Act
        var recent = await client.GetFromJsonAsync<HasRecentVisitResponse>(
            $"/visits/recent?patientId={patient.Id}",
            ApiJson.Options
        );

        // Assert
        await Assert.That(recent!.HasRecentVisit).IsFalse();
        await Assert.That(recent.ExistingVisitDate).IsNull();
    }
}
