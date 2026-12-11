using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Patients;

/// <summary>
/// Registration fields on the edit patient form (upstream #528): remarks, scoliosis, pallor and puberty are read
/// from and written to the patient's earliest visit through <c>GET</c> and <c>PATCH /patients/{id}</c>.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class RegistrationFieldsTests(AppFixture fixture)
{
    private static readonly DateTimeOffset ChildBirth = DateTimeOffset.UtcNow.AddYears(-10).Date;
    private static readonly DateTimeOffset AdultBirth = new(1985, 5, 6, 0, 0, 0, TimeSpan.Zero);

    private record Registered(Guid PatientId, Guid VisitId, Guid VillageId, Guid? VitalsId);

    private async Task<HttpClient> AdminAsync()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        return client;
    }

    private static async Task<Registered> RegisterAsync(
        HttpClient client,
        string gender = "female",
        DateTimeOffset? dateOfBirth = null,
        string? remarks = null,
        object? vitals = null
    )
    {
        var village = await ClinicSetup.CreateVillageAsync(client);
        var response = await client.PostAsJsonAsync(
            "/patients",
            new
            {
                name = $"Registration fields {ClinicSetup.Suffix()}",
                gender,
                dateOfBirth = dateOfBirth ?? ChildBirth,
                drugAllergy = "None",
                villageCodeId = village,
                registrationRemarks = remarks,
                vitals,
            },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        Guid? vitalsId = body.GetProperty("vitalsId").ValueKind == JsonValueKind.String ? ClinicSetup.ReadGuid(body, "vitalsId") : null;
        return new Registered(ClinicSetup.ReadGuid(body, "id"), ClinicSetup.ReadGuid(body, "visitId"), village, vitalsId);
    }

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, Guid patientId, object body) =>
        client.PatchAsJsonAsync($"/patients/{patientId}", body, ApiJson.Options);

    private static Task<JsonElement> GetPatientAsync(HttpClient client, Guid patientId) =>
        client.GetFromJsonAsync<JsonElement>($"/patients/{patientId}", ApiJson.Options);

    private static bool IsNull(JsonElement body, string name) => body.GetProperty(name).ValueKind == JsonValueKind.Null;

    [Test]
    public async Task Get_ReturnsTheRegistrationFieldsOfTheEarliestVisit_AndNullsWhenNoneWereRecorded()
    {
        // Arrange
        var client = await AdminAsync();
        var withRemarks = await RegisterAsync(client, remarks: "  Came with her aunt  ");
        var bare = await RegisterAsync(client);

        // Act
        var first = await GetPatientAsync(client, withRemarks.PatientId);
        var second = await GetPatientAsync(client, bare.PatientId);

        // Assert
        await Assert.That(first.GetProperty("registrationRemarks").GetString()).IsEqualTo("Came with her aunt");
        foreach (var name in new[] { "scoliosis", "pallor", "voiceChange", "voiceChangeAge", "pubarche", "pubarcheAge", "menarche", "menarcheAge", "thelarche", "thelarcheAge" })
        {
            await Assert.That(IsNull(first, name)).IsTrue().Because(name);
        }

        await Assert.That(IsNull(second, "registrationRemarks")).IsTrue();
    }

    [Test]
    public async Task Patch_RegistrationRemarks_ChangesTheEarliestVisitOnly_AndOmittedStaysUnchanged()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, remarks: "first remarks");
        var later = await client.PostAsJsonAsync(
            "/visits",
            new { patientId = patient.PatientId, villageCodeId = patient.VillageId, date = DateTimeOffset.UtcNow.AddSeconds(30), registrationRemarks = "later visit" },
            ApiJson.Options
        );
        later.EnsureSuccessStatusCode();
        var laterId = ClinicSetup.ReadGuid(await later.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        // Act
        var changed = await PatchAsync(client, patient.PatientId, new { registrationRemarks = "  Updated at the edit form  " });
        var changedBody = await changed.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var untouched = await PatchAsync(client, patient.PatientId, new { contactNo = "012 000 111" });
        var untouchedBody = await untouched.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var firstVisit = await client.GetFromJsonAsync<JsonElement>($"/visits/{patient.VisitId}", ApiJson.Options);
        var laterVisit = await client.GetFromJsonAsync<JsonElement>($"/visits/{laterId}", ApiJson.Options);
        var cleared = await PatchAsync(client, patient.PatientId, new { registrationRemarks = "   " });
        var clearedBody = await cleared.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        // Assert
        await Assert.That(changed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(changedBody.GetProperty("registrationRemarks").GetString()).IsEqualTo("Updated at the edit form");
        await Assert.That(untouchedBody.GetProperty("registrationRemarks").GetString()).IsEqualTo("Updated at the edit form");
        await Assert.That(firstVisit.GetProperty("registrationRemarks").GetString()).IsEqualTo("Updated at the edit form");
        await Assert.That(laterVisit.GetProperty("registrationRemarks").GetString()).IsEqualTo("later visit");
        await Assert.That(IsNull(clearedBody, "registrationRemarks")).IsTrue();
        await Assert.That(IsNull(await GetPatientAsync(client, patient.PatientId), "registrationRemarks")).IsTrue();
        await Assert.That((await client.GetFromJsonAsync<JsonElement>($"/visits/{laterId}", ApiJson.Options)).GetProperty("registrationRemarks").GetString()).IsEqualTo("later visit");
    }

    [Test]
    public async Task Patch_RemarksOver2000Characters_AreRefused()
    {
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, remarks: "keep");

        var tooLong = await PatchAsync(client, patient.PatientId, new { registrationRemarks = new string('x', 2001) });
        var atLimit = await PatchAsync(client, patient.PatientId, new { registrationRemarks = new string('y', 2000) });

        await Assert.That(tooLong.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(atLimit.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Patch_ChildFields_CreateTheMissingVitalsChildVitalsAndPuberty_OnTheEarliestVisit()
    {
        // Arrange: a registration without vitals.
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female");
        var noVitals = await client.GetAsync($"/visits/{patient.VisitId}/vitals");

        // Act
        var response = await PatchAsync(
            client,
            patient.PatientId,
            new { scoliosis = " abnormal ", pallor = true, menarche = true, menarcheAge = 12, thelarche = false }
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var read = await GetPatientAsync(client, patient.PatientId);
        var vitals = await client.GetFromJsonAsync<JsonElement>($"/visits/{patient.VisitId}/vitals", ApiJson.Options);
        var vitalsId = ClinicSetup.ReadGuid(vitals, "id");
        var child = await client.GetFromJsonAsync<JsonElement>($"/vitals/{vitalsId}/child-vitals", ApiJson.Options);
        var puberty = await client.GetFromJsonAsync<JsonElement>($"/vitals/{vitalsId}/puberty", ApiJson.Options);

        // Assert
        await Assert.That(noVitals.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        foreach (var view in new[] { body, read })
        {
            await Assert.That(view.GetProperty("scoliosis").GetString()).IsEqualTo("abnormal");
            await Assert.That(view.GetProperty("pallor").GetBoolean()).IsTrue();
            await Assert.That(view.GetProperty("menarche").GetBoolean()).IsTrue();
            await Assert.That(view.GetProperty("menarcheAge").GetInt32()).IsEqualTo(12);
            await Assert.That(view.GetProperty("thelarche").GetBoolean()).IsFalse();
            await Assert.That(IsNull(view, "thelarcheAge")).IsTrue();
            await Assert.That(IsNull(view, "voiceChange")).IsTrue();
        }

        await Assert.That(child.GetProperty("scoliosis").GetString()).IsEqualTo("abnormal");
        await Assert.That(child.GetProperty("pallor").GetBoolean()).IsTrue();
        await Assert.That(puberty.GetProperty("menarche").GetBoolean()).IsTrue();
        await Assert.That(puberty.GetProperty("menarcheAge").GetInt32()).IsEqualTo(12);
    }

    [Test]
    public async Task Patch_ChildFields_ReuseTheExistingVitalsAndKeepItsMeasurements()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "male", vitals: new { height = 140.5m, weight = 33m });

        // Act
        var response = await PatchAsync(client, patient.PatientId, new { pallor = false, pubarche = true, pubarcheAge = 11, voiceChange = false });
        var vitals = await client.GetFromJsonAsync<JsonElement>($"/visits/{patient.VisitId}/vitals", ApiJson.Options);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(ClinicSetup.ReadGuid(vitals, "id")).IsEqualTo(patient.VitalsId!.Value);
        await Assert.That(vitals.GetProperty("height").GetDecimal()).IsEqualTo(140.5m);
        await Assert.That(vitals.GetProperty("weight").GetDecimal()).IsEqualTo(33m);
        var read = await GetPatientAsync(client, patient.PatientId);
        await Assert.That(read.GetProperty("pallor").GetBoolean()).IsFalse();
        await Assert.That(read.GetProperty("pubarcheAge").GetInt32()).IsEqualTo(11);
    }

    [Test]
    public async Task Patch_Partially_LeavesTheOmittedFieldsAlone_AndAMilestoneTurnedOffDropsItsAge()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female");
        (await PatchAsync(client, patient.PatientId, new { scoliosis = "normal", pallor = true, menarche = true, menarcheAge = 11, thelarche = true, thelarcheAge = 9 })).EnsureSuccessStatusCode();

        // Act
        var onlyAge = await PatchAsync(client, patient.PatientId, new { menarcheAge = 12 });
        var onlyPallor = await PatchAsync(client, patient.PatientId, new { pallor = false });
        var afterPartials = await GetPatientAsync(client, patient.PatientId);
        var turnedOff = await PatchAsync(client, patient.PatientId, new { thelarche = false });
        var afterOff = await GetPatientAsync(client, patient.PatientId);
        var blankScoliosis = await PatchAsync(client, patient.PatientId, new { scoliosis = " " });
        var afterBlank = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(onlyAge.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(onlyPallor.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterPartials.GetProperty("menarcheAge").GetInt32()).IsEqualTo(12);
        await Assert.That(afterPartials.GetProperty("pallor").GetBoolean()).IsFalse();
        await Assert.That(afterPartials.GetProperty("scoliosis").GetString()).IsEqualTo("normal");
        await Assert.That(afterPartials.GetProperty("thelarcheAge").GetInt32()).IsEqualTo(9);
        await Assert.That(turnedOff.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(afterOff.GetProperty("thelarche").GetBoolean()).IsFalse();
        await Assert.That(IsNull(afterOff, "thelarcheAge")).IsTrue();
        await Assert.That(afterOff.GetProperty("menarche").GetBoolean()).IsTrue();
        await Assert.That(blankScoliosis.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(IsNull(afterBlank, "scoliosis")).IsTrue();
        await Assert.That(afterBlank.GetProperty("menarcheAge").GetInt32()).IsEqualTo(12);
    }

    [Test]
    public async Task Patch_PubertyRules_AgesNeedTheirMilestone_AndOnlyTheGendersMilestonesAreAccepted()
    {
        // Arrange
        var client = await AdminAsync();
        var girl = await RegisterAsync(client, "female");
        var boy = await RegisterAsync(client, "male");

        // Act
        var ageWithFalse = await PatchAsync(client, girl.PatientId, new { menarche = false, menarcheAge = 12 });
        var ageWithoutMilestone = await PatchAsync(client, girl.PatientId, new { thelarcheAge = 10 });
        var zeroAge = await PatchAsync(client, girl.PatientId, new { menarche = true, menarcheAge = 0 });
        var girlMale = await PatchAsync(client, girl.PatientId, new { voiceChange = true });
        var girlMaleAge = await PatchAsync(client, girl.PatientId, new { pubarcheAge = 9 });
        var boyFemale = await PatchAsync(client, boy.PatientId, new { thelarche = false });
        var rejectedStored = await GetPatientAsync(client, girl.PatientId);

        // Assert
        foreach (var response in new[] { ageWithFalse, ageWithoutMilestone, zeroAge, girlMale, girlMaleAge, boyFemale })
        {
            await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        }

        // A refused edit changes nothing.
        await Assert.That(IsNull(rejectedStored, "menarche")).IsTrue();
        await Assert.That(IsNull(rejectedStored, "voiceChange")).IsTrue();
    }

    [Test]
    public async Task Patch_ChangingTheGenderWithPuberty_ClearsTheOtherGendersAnswers()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female");
        (await PatchAsync(client, patient.PatientId, new { menarche = true, menarcheAge = 11, thelarche = true, thelarcheAge = 9 })).EnsureSuccessStatusCode();

        // Act
        var response = await PatchAsync(client, patient.PatientId, new { gender = "male", voiceChange = true, voiceChangeAge = 13 });
        var read = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(read.GetProperty("voiceChange").GetBoolean()).IsTrue();
        await Assert.That(read.GetProperty("voiceChangeAge").GetInt32()).IsEqualTo(13);
        foreach (var name in new[] { "menarche", "menarcheAge", "thelarche", "thelarcheAge" })
        {
            await Assert.That(IsNull(read, name)).IsTrue().Because(name);
        }
    }

    [Test]
    public async Task Patch_ChildFieldsOfAnAdult_AreIgnored_ButRemarksAreStored_AndACorrectedBirthDateDecides()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female", AdultBirth);

        // Act
        var adult = await PatchAsync(client, patient.PatientId, new { registrationRemarks = "adult", scoliosis = "abnormal", pallor = true, menarche = true });
        var adultRead = await GetPatientAsync(client, patient.PatientId);
        var noVitals = await client.GetAsync($"/visits/{patient.VisitId}/vitals");
        var corrected = await PatchAsync(client, patient.PatientId, new { dateOfBirth = ChildBirth, scoliosis = "abnormal", pallor = true });
        var childRead = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(adult.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(adultRead.GetProperty("registrationRemarks").GetString()).IsEqualTo("adult");
        await Assert.That(IsNull(adultRead, "scoliosis")).IsTrue();
        await Assert.That(IsNull(adultRead, "pallor")).IsTrue();
        await Assert.That(IsNull(adultRead, "menarche")).IsTrue();
        await Assert.That(noVitals.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(corrected.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(childRead.GetProperty("scoliosis").GetString()).IsEqualTo("abnormal");
        await Assert.That(childRead.GetProperty("pallor").GetBoolean()).IsTrue();
    }

    [Test]
    public async Task Patch_AtAge18_KeepsChildFieldsAndPuberty()
    {
        // Arrange: exactly 18 today on the clinic calendar (UTC+7). Postgres needs offset 0.
        var client = await AdminAsync();
        var clinicToday = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).Date;
        var age18Birth = new DateTimeOffset(clinicToday.AddYears(-18), TimeSpan.Zero);
        var patient = await RegisterAsync(client, "female", age18Birth);

        // Act
        var response = await PatchAsync(
            client,
            patient.PatientId,
            new { scoliosis = "abnormal", pallor = true, menarche = true, menarcheAge = 13 }
        );
        var read = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(read.GetProperty("scoliosis").GetString()).IsEqualTo("abnormal");
        await Assert.That(read.GetProperty("pallor").GetBoolean()).IsTrue();
        await Assert.That(read.GetProperty("menarche").GetBoolean()).IsTrue();
        await Assert.That(read.GetProperty("menarcheAge").GetInt32()).IsEqualTo(13);
    }

    [Test]
    public async Task Patch_RegistrationFieldsForAPatientWithNoVisit_IsRefusedWithConflict_AndChangesNothing()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female");
        (await client.DeleteAsync($"/visits/{patient.VisitId}")).EnsureSuccessStatusCode();

        // Act
        var refused = await PatchAsync(client, patient.PatientId, new { name = "Renamed no visit", registrationRemarks = "nowhere to put it" });
        var refusedChild = await PatchAsync(client, patient.PatientId, new { pallor = true });
        var demographicsOnly = await PatchAsync(client, patient.PatientId, new { name = "Renamed no visit" });
        var read = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(refused.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(refusedChild.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That(demographicsOnly.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(read.GetProperty("name").GetString()).IsEqualTo("Renamed no visit");
        await Assert.That(IsNull(read, "registrationRemarks")).IsTrue();
        await Assert.That(IsNull(read, "pallor")).IsTrue();
    }

    [Test]
    public async Task Patch_AllRegistrationAndDemographicFieldsTogether_AreAllOrNothing()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "female", remarks: "before");

        // Act: the puberty rule fails, so neither the name nor the remarks may be saved.
        var refused = await PatchAsync(client, patient.PatientId, new { name = "Should not stick", registrationRemarks = "nor this", menarche = false, menarcheAge = 3 });
        var after = await GetPatientAsync(client, patient.PatientId);
        var accepted = await PatchAsync(client, patient.PatientId, new { name = "Sticks", registrationRemarks = "and this", pallor = true });
        var stored = await GetPatientAsync(client, patient.PatientId);

        // Assert
        await Assert.That(refused.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(after.GetProperty("name").GetString()).IsNotEqualTo("Should not stick");
        await Assert.That(after.GetProperty("registrationRemarks").GetString()).IsEqualTo("before");
        await Assert.That(accepted.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(stored.GetProperty("name").GetString()).IsEqualTo("Sticks");
        await Assert.That(stored.GetProperty("registrationRemarks").GetString()).IsEqualTo("and this");
        await Assert.That(stored.GetProperty("pallor").GetBoolean()).IsTrue();
    }

    [Test]
    public async Task Patch_ReplayedTwice_LeavesTheSameState()
    {
        // Arrange
        var client = await AdminAsync();
        var patient = await RegisterAsync(client, "male");
        var edit = new { registrationRemarks = "replay", scoliosis = "normal", pallor = false, voiceChange = true, voiceChangeAge = 12 };

        // Act
        var first = await PatchAsync(client, patient.PatientId, edit);
        var second = await PatchAsync(client, patient.PatientId, edit);
        var read = await GetPatientAsync(client, patient.PatientId);
        var vitals = await client.GetFromJsonAsync<JsonElement>($"/visits/{patient.VisitId}/vitals", ApiJson.Options);

        // Assert
        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(second.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(read.GetProperty("voiceChangeAge").GetInt32()).IsEqualTo(12);
        await Assert.That(read.GetProperty("scoliosis").GetString()).IsEqualTo("normal");
        // One vitals record, one child-vitals and one puberty row: the second replay created nothing.
        await Assert.That(vitals.GetProperty("id").ValueKind).IsEqualTo(JsonValueKind.String);
        var vitalsId = ClinicSetup.ReadGuid(vitals, "id");
        await Assert.That((await client.GetAsync($"/vitals/{vitalsId}/child-vitals")).StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That((await client.GetAsync($"/vitals/{vitalsId}/puberty")).StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Patch_IfUnmodifiedSince_RefusesToOverwriteAnotherUsersLaterChangeToTheVisit()
    {
        // Arrange
        var admin = await AdminAsync();
        var registration = fixture.CreateApiClient();
        await registration.LoginAsync(ClinicApi.RegistrationEmail);
        var patient = await RegisterAsync(admin, "female", remarks: "original");
        var queuedAt = DateTimeOffset.UtcNow.AddMinutes(-5);
        (await PatchAsync(registration, patient.PatientId, new { registrationRemarks = "edited by registration" })).EnsureSuccessStatusCode();

        // Act
        using var stale = new HttpRequestMessage(HttpMethod.Patch, $"/patients/{patient.PatientId}")
        {
            Content = JsonContent.Create(new { registrationRemarks = "queued offline" }, options: ApiJson.Options),
        };
        stale.Headers.IfUnmodifiedSince = queuedAt;
        var refused = await admin.SendAsync(stale);
        var body = await refused.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        using var fresh = new HttpRequestMessage(HttpMethod.Patch, $"/patients/{patient.PatientId}")
        {
            Content = JsonContent.Create(new { registrationRemarks = "after reload" }, options: ApiJson.Options),
        };
        fresh.Headers.IfUnmodifiedSince = DateTimeOffset.UtcNow.AddMinutes(1);
        var accepted = await admin.SendAsync(fresh);

        // Assert
        await Assert.That(refused.StatusCode).IsEqualTo(HttpStatusCode.PreconditionFailed);
        await Assert.That(body.GetProperty("recordType").GetString()).IsEqualTo("Visit");
        await Assert.That(accepted.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That((await GetPatientAsync(admin, patient.PatientId)).GetProperty("registrationRemarks").GetString()).IsEqualTo("after reload");
    }

    [Test]
    public async Task Patch_ByRegistrationStaff_IsAllowed_ByOtherRolesNot()
    {
        // Arrange
        var admin = await AdminAsync();
        var patient = await RegisterAsync(admin, "female");
        var registration = fixture.CreateApiClient();
        await registration.LoginAsync(ClinicApi.RegistrationEmail);
        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);

        // Act
        var allowed = await PatchAsync(registration, patient.PatientId, new { registrationRemarks = "by registration", pallor = true });
        var refused = await PatchAsync(doctor, patient.PatientId, new { registrationRemarks = "by doctor" });
        var doctorReads = await doctor.GetAsync($"/patients/{patient.PatientId}");

        // Assert
        await Assert.That(allowed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(refused.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorReads.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That((await doctorReads.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options)).GetProperty("registrationRemarks").GetString()).IsEqualTo("by registration");
    }
}
