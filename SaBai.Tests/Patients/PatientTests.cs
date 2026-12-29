using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SaBai.API.Domain;
using SaBai.Tests.Support;
using LatestVisitResponse = SaBai.API.Endpoints.Patients.WithLatestVisit.Get.Response;
using PatientListResponse = SaBai.API.Endpoints.Patients.List.Get.Response;
using PatientResponse = SaBai.API.Endpoints.Patients.Get.Response;
using VisitResponse = SaBai.API.Endpoints.Visits.Get.Response;

namespace SaBai.Tests.Patients;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class PatientTests(AppFixture fixture)
{
    [Test]
    public async Task PhoneNumber_RejectsNonDigitsAndPreservesLeadingZeros()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSamples.CreateVillageAsync(client, ClinicSamples.Code());
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, "Phone validation");
        foreach (var invalid in new[] { "NA", "NIL", "+855123", "088 234 567" })
        {
            var rejected = await client.PatchAsJsonAsync($"/patients/{patient.Id}", new { contactNo = invalid }, ApiJson.Options);
            await Assert.That(rejected.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        }
        var valid = await client.PatchAsJsonAsync($"/patients/{patient.Id}", new { contactNo = "088234567" }, ApiJson.Options);
        await Assert.That(valid.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var fetched = await client.GetFromJsonAsync<JsonElement>($"/patients/{patient.Id}", ApiJson.Options);
        await Assert.That(fetched.GetProperty("contactNo").GetString()).IsEqualTo("088234567");
        var cleared = await client.PatchAsJsonAsync($"/patients/{patient.Id}", new { contactNo = "" }, ApiJson.Options);
        await Assert.That(cleared.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task IdentificationNumber_RejectsNonDigitsAndPreservesLeadingZeros()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var village = await ClinicSamples.CreateVillageAsync(client, ClinicSamples.Code());
        foreach (var invalid in new[] { "NA", "NIL", "123A", "123-45" })
        {
            var rejected = await client.PostAsJsonAsync("/patients", new {
                name = "ID validation", identificationNumber = invalid, gender = Gender.Female,
                dateOfBirth = new DateTimeOffset(1990, 1, 1, 0, 0, 0, TimeSpan.Zero),
                drugAllergy = "None", villageCodeId = village.Id,
            }, ApiJson.Options);
            await Assert.That(rejected.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        }
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, "Optional ID");
        var invalidPatch = await client.PatchAsJsonAsync($"/patients/{patient.Id}", new { identificationNumber = "NIL" }, ApiJson.Options);
        await Assert.That(invalidPatch.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        var number = "00" + string.Concat(Guid.NewGuid().ToByteArray().Select(b => b.ToString("D3")));
        var valid = await client.PatchAsJsonAsync($"/patients/{patient.Id}", new { identificationNumber = number }, ApiJson.Options);
        await Assert.That(valid.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var fetched = await client.GetFromJsonAsync<JsonElement>($"/patients/{patient.Id}", ApiJson.Options);
        await Assert.That(fetched.GetProperty("identificationNumber").GetString()).IsEqualTo(number);
    }

    [Test]
    public async Task Create_PersistsPatientVisitAndVitals()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(
            client,
            code,
            colorHex: "#102030",
            name: $"Reg {code}"
        );

        // Act
        var created = await client.PostAsJsonAsync(
            "/patients",
            new
            {
                name = "Siti Aminah",
                identificationNumber = string.Concat(Guid.NewGuid().ToByteArray().Select(b => b.ToString("D3"))),
                contactNo = "011223344",
                gender = Gender.Female,
                dateOfBirth = new DateTimeOffset(1990, 5, 1, 0, 0, 0, TimeSpan.Zero),
                drugAllergy = "None",
                hasPoorCard = true,
                hasBS2Card = false,
                hasSabaiCard = true,
                toGetReport = true,
                villageCodeId = village.Id,
                vitals = new
                {
                    temperature = 36.6m,
                    height = 160m,
                    weight = 55m,
                    systolic = 120,
                    diastolic = 80,
                    heartRate = 72,
                },
            },
            ApiJson.Options
        );
        var body =
            await created.Content.ReadFromJsonAsync<SaBai.API.Endpoints.Patients.Create.Post.Response>(
                ApiJson.Options
            );
        var visit = await client.GetFromJsonAsync<VisitResponse>(
            $"/visits/{body!.VisitId}",
            ApiJson.Options
        );
        var patient = await client.GetFromJsonAsync<PatientResponse>(
            $"/patients/{body.Id}",
            ApiJson.Options
        );

        // Assert
        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(created.Headers.Location).IsNotNull();
        await Assert.That(created.Headers.Location!.ToString()).Contains($"/patients/{body.Id}");
        await Assert.That(body.DisplayId).StartsWith(code);
        await Assert.That(body.FilterString).Contains("Siti Aminah");
        await Assert.That(body.VillageCode).IsEqualTo(code);
        await Assert.That(body.Gender).IsEqualTo(Gender.Female);
        await Assert.That(body.DrugAllergy).IsEqualTo("None");
        await Assert.That(body.VisitId).IsNotEqualTo(Guid.Empty);
        await Assert.That(body.VitalsId).IsNotNull();
        await Assert.That(body.LastVisitId).IsEqualTo(body.VisitId);
        await Assert.That(visit!.Status).IsEqualTo(Visit.StartedStatus);
        await Assert.That(visit.PatientName).IsEqualTo("Siti Aminah");
        await Assert.That(visit.VillageCode).IsEqualTo(code);
        await Assert.That(visit.VillageColorHex).IsEqualTo("#102030");
        await Assert.That(patient!.DisplayId).IsEqualTo(body.DisplayId);
        await Assert.That(patient.HasPoorCard).IsTrue();
        await Assert.That(patient.HasSabaiCard).IsTrue();
    }

    [Test]
    public async Task List_FiltersNameAndVillageCodeIgnoringCase()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code().ToUpperInvariant();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var name = $"Filter {code}";
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, name);

        // Act
        var matched = await client.GetFromJsonAsync<PatientListResponse>(
            $"/patients?name={Uri.EscapeDataString(name.ToLowerInvariant())}&villageCode={Uri.EscapeDataString(code.ToLowerInvariant())}",
            ApiJson.Options
        );
        var missed = await client.GetFromJsonAsync<PatientListResponse>(
            $"/patients?name=zz{Guid.NewGuid():N}",
            ApiJson.Options
        );

        // Assert
        await Assert
            .That(
                matched!.Patients.Any(x =>
                    x.Id == patient.Id && x.DisplayId == patient.DisplayId && x.DisplayId.StartsWith(code, StringComparison.Ordinal)
                )
            )
            .IsTrue();
        await Assert.That(missed!.Patients.Any(x => x.Id == patient.Id)).IsFalse();
    }

    [Test]
    public async Task WithLatestVisit_PutsVisitedPatientsBeforeVisitLessOnes()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code, colorHex: "#ABCDEF");
        var recentName = $"Recent {code}";
        var olderName = $"Older {code}";
        var noneName = $"None {code}";
        var recent = await ClinicSamples.RegisterAsync(client, village.Id, recentName);
        var older = await ClinicSamples.RegisterAsync(client, village.Id, olderName);
        var none = await ClinicSamples.RegisterAsync(client, village.Id, noneName);
        var aged = await client.PatchAsJsonAsync(
            $"/visits/{older.VisitId}",
            new { date = DateTimeOffset.UtcNow.AddDays(-2) },
            ApiJson.Options
        );
        var removed = await client.DeleteAsync($"/visits/{none.VisitId}");

        // Act
        var listed = await client.GetFromJsonAsync<LatestVisitResponse>(
            "/patients/with-latest-visit",
            ApiJson.Options
        );
        var names = listed!.Patients.Select(x => x.Name).ToList();
        var recentRow = listed.Patients.Single(x => x.Id == recent.Id);

        // Assert
        await Assert.That(aged.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(removed.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(names.IndexOf(recentName) < names.IndexOf(olderName)).IsTrue();
        await Assert.That(names.IndexOf(olderName) < names.IndexOf(noneName)).IsTrue();
        await Assert.That(recentRow.VillageColorHex).IsEqualTo("#ABCDEF");
        await Assert.That(recentRow.LastVisitId).IsEqualTo(recent.VisitId);
    }

    [Test]
    public async Task Patch_DuplicateIdentificationNumber_ReturnsConflict()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var identificationNumber = string.Concat(Guid.NewGuid().ToByteArray().Select(b => b.ToString("D3")));
        await ClinicSamples.RegisterAsync(
            client,
            village.Id,
            $"First {code}",
            identificationNumber
        );
        var second = await ClinicSamples.RegisterAsync(
            client,
            village.Id,
            $"Second {code}",
            string.Concat(Guid.NewGuid().ToByteArray().Select(b => b.ToString("D3")))
        );

        // Act
        var conflict = await client.PatchAsJsonAsync(
            $"/patients/{second.Id}",
            new { identificationNumber = $"  {identificationNumber}  " },
            ApiJson.Options
        );
        var problem = await conflict.Content.ReadAsStringAsync();

        // Assert
        await Assert.That(conflict.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert
            .That(problem)
            .Contains("Another patient already has this identification number.");
    }

    [Test]
    public async Task Delete_IsSoft_HidesPatientAndVisits_UntilRestore()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var code = ClinicSamples.Code();
        var village = await ClinicSamples.CreateVillageAsync(client, code);
        var patient = await ClinicSamples.RegisterAsync(client, village.Id, $"Soft {code}");

        // Act
        var deleted = await client.DeleteAsync($"/patients/{patient.Id}");
        var fetched = await client.GetAsync($"/patients/{patient.Id}");
        var visit = await client.GetAsync($"/visits/{patient.VisitId}");
        var list = await client.GetFromJsonAsync<PatientListResponse>("/patients", ApiJson.Options);
        var trash = await client.GetFromJsonAsync<SaBai.API.Endpoints.Patients.ListDeleted.Get.Response>(
            "/patients/deleted",
            ApiJson.Options
        );
        var restored = await client.PostAsync($"/patients/{patient.Id}/restore", null);
        var back = await client.GetAsync($"/patients/{patient.Id}");
        var backVisit = await client.GetAsync($"/visits/{patient.VisitId}");

        // Assert
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(fetched.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(visit.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(list!.Patients.Any(x => x.Id == patient.Id)).IsFalse();
        await Assert.That(trash!.Patients.Any(x => x.Id == patient.Id && x.DeletedAt != null)).IsTrue();
        await Assert.That(restored.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(back.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(backVisit.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delete_UnknownPatient_ReturnsNotFound()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var deleted = await client.DeleteAsync($"/patients/{Guid.NewGuid()}");

        // Assert
        await Assert.That(deleted.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WithoutToken_ReturnsUnauthorized()
    {
        // Arrange
        var client = fixture.CreateApiClient();

        // Act
        var response = await client.GetAsync("/patients");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }
}
