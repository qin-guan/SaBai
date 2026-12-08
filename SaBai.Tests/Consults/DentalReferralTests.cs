using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Npgsql;
using SaBai.Tests.Support;

namespace SaBai.Tests.Consults;

/// <summary>
/// Dental referrals are ordinary referrals (Kind = Dental) next to the medical ones: created with
/// <c>POST /referrals</c>, listed with the others, read through the visit rather than a consult. Every
/// assertion is scoped to the records the test made (the test database is shared and used concurrently).
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class DentalReferralTests(AppFixture fixture)
{
    [Test]
    public async Task Create_AsDentist_ReturnsADentalReferralThatReadsBackWithPatientAndVillage()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var setup = await SetupDentalAsync(admin);

        // Act
        var created = await dentist.PostAsJsonAsync(
            "/referrals",
            new
            {
                dentalConsultId = setup.DentalConsultId,
                referredFor = "  Extraction  ",
                referralNotes = "upper left molar",
                referralSummary = "Molar out",
                priority = "Urgent",
                recommendedFacility = "  Provincial Dental Clinic ",
            },
            ApiJson.Options
        );
        var body = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = ClinicSetup.ReadGuid(body, "id");
        var fetched = await dentist.GetAsync($"/referrals/{id}");
        var read = await fetched.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        // Assert
        await Assert.That(created.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(body.GetProperty("kind").GetString()).IsEqualTo("Dental");
        await Assert.That(ClinicSetup.ReadGuid(body, "visitId")).IsEqualTo(setup.VisitId);
        await Assert.That(ClinicSetup.ReadGuid(body, "dentalConsultId")).IsEqualTo(setup.DentalConsultId);
        await Assert.That(body.GetProperty("consultId").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(body.GetProperty("doctorId").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(body.GetProperty("doctorNickname").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(body.GetProperty("referredFor").GetString()).IsEqualTo("Extraction");
        await Assert.That(body.GetProperty("priority").GetString()).IsEqualTo("Urgent");
        await Assert.That(body.GetProperty("recommendedFacility").GetString()).IsEqualTo("Provincial Dental Clinic");
        await Assert.That(body.GetProperty("referralState").GetString()).IsEqualTo("New");
        await Assert.That(body.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
        await Assert.That(fetched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(read.GetProperty("kind").GetString()).IsEqualTo("Dental");
        await Assert.That(ClinicSetup.ReadGuid(read, "patientId")).IsEqualTo(setup.PatientId);
        await Assert.That(read.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
        await Assert.That(read.GetProperty("patientGender").GetString()).IsEqualTo("female");
        await Assert.That(read.GetProperty("villageCode").GetString()).IsEqualTo(setup.VillageCode);
        await Assert.That(ClinicSetup.ReadGuid(read, "villageCodeId")).IsEqualTo(setup.VillageId);
        await Assert.That(read.GetProperty("referralNotes").GetString()).IsEqualTo("upper left molar");
        await Assert.That(read.GetProperty("referralSummary").GetString()).IsEqualTo("Molar out");
        // The dental consult has no date of its own: the date is when it was recorded.
        await Assert.That(read.GetProperty("consultDate").GetDateTimeOffset()).IsGreaterThan(DateTimeOffset.UtcNow.AddMinutes(-10));
    }

    [Test]
    public async Task List_ShowsDentalReferralsAmongTheMedicalOnes_WithTheRightPatientAndVillage()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var dentalId = await CreateDentalAsync(admin, setup, "Perio");
        var medical = await SetupMedicalAsync(admin);
        var medicalId = await CreateMedicalAsync(admin, medical.ConsultId, "Cardiology");

        // Act
        var response = await admin.GetAsync("/referrals");
        var items = await response.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var dental = items!.Single(x => ClinicSetup.ReadGuid(x, "id") == dentalId);
        var medicalItem = items!.Single(x => ClinicSetup.ReadGuid(x, "id") == medicalId);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(dental.GetProperty("kind").GetString()).IsEqualTo("Dental");
        await Assert.That(dental.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
        await Assert.That(dental.GetProperty("villageCode").GetString()).IsEqualTo(setup.VillageCode);
        await Assert.That(ClinicSetup.ReadGuid(dental, "visitId")).IsEqualTo(setup.VisitId);
        await Assert.That(dental.GetProperty("consultId").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(ClinicSetup.ReadGuid(dental, "dentalConsultId")).IsEqualTo(setup.DentalConsultId);
        await Assert.That(dental.GetProperty("doctorId").ValueKind).IsEqualTo(JsonValueKind.Null);
        // A medical referral is unchanged: its consult and doctor, kind Medical, and the patient of its visit.
        await Assert.That(medicalItem.GetProperty("kind").GetString()).IsEqualTo("Medical");
        await Assert.That(ClinicSetup.ReadGuid(medicalItem, "consultId")).IsEqualTo(medical.ConsultId);
        await Assert.That(ClinicSetup.ReadGuid(medicalItem, "visitId")).IsEqualTo(medical.VisitId);
        await Assert.That(medicalItem.GetProperty("dentalConsultId").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(medicalItem.GetProperty("patientName").GetString()).IsEqualTo(medical.PatientName);
        await Assert.That(medicalItem.GetProperty("doctorId").ValueKind).IsEqualTo(JsonValueKind.String);
    }

    [Test]
    public async Task ListForTheDentalConsult_HoldsOnlyItsDentalReferrals_AndTheConsultListHoldsOnlyMedicalOnes()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var setup = await SetupDentalAsync(admin);
        var first = await CreateDentalAsync(admin, setup, "Restorative");
        var second = await CreateDentalAsync(admin, setup, "Perio");
        var other = await SetupDentalAsync(admin);
        var elsewhere = await CreateDentalAsync(admin, other, "Other");
        var medicalConsult = await ClinicSetup.CreateConsultAsync(admin, setup.VisitId, "same visit");
        var medicalId = await CreateMedicalAsync(admin, medicalConsult, "Cardiology");

        // Act
        var listed = await dentist.GetAsync($"/visits/{setup.VisitId}/dental/referrals");
        var items = await listed.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var ids = items!.Select(x => ClinicSetup.ReadGuid(x, "id")).ToList();
        var byConsult = await admin.GetAsync($"/consults/{medicalConsult}/referrals");
        var consultIds = (await byConsult.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options))!
            .Select(x => ClinicSetup.ReadGuid(x, "id"))
            .ToList();
        var noDental = await dentist.GetAsync($"/visits/{ClinicSetup.MissingId}/dental/referrals");

        // Assert
        await Assert.That(listed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(ids).IsEquivalentTo([second, first]);
        await Assert.That(ids).DoesNotContain(elsewhere);
        await Assert.That(ids).DoesNotContain(medicalId);
        await Assert.That(items!.All(x => x.GetProperty("kind").GetString() == "Dental")).IsTrue();
        await Assert.That(consultIds).IsEquivalentTo([medicalId]);
        await Assert.That(noDental.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Create_ValidatesTheParentAndTheFields()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var medical = await SetupMedicalAsync(admin);

        // Act
        var both = await PostAsync(admin, new { consultId = medical.ConsultId, dentalConsultId = setup.DentalConsultId, referredFor = "x" });
        var neither = await PostAsync(admin, new { referredFor = "x" });
        var missing = await PostAsync(admin, new { dentalConsultId = ClinicSetup.MissingId, referredFor = "x" });
        var emptyReason = await PostAsync(admin, new { dentalConsultId = setup.DentalConsultId, referredFor = "" });
        var badPriority = await PostAsync(admin, new { dentalConsultId = setup.DentalConsultId, referredFor = "x", priority = "Whenever" });
        var longFacility = await PostAsync(admin, new { dentalConsultId = setup.DentalConsultId, referredFor = "x", recommendedFacility = new string('f', 256) });
        var facility255 = await PostAsync(admin, new { dentalConsultId = setup.DentalConsultId, referredFor = "x", recommendedFacility = new string('f', 255) });

        // Assert
        await Assert.That(both).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(neither).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(missing).IsEqualTo(HttpStatusCode.NotFound);
        await Assert.That(emptyReason).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(badPriority).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(longFacility).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(facility255).IsEqualTo(HttpStatusCode.Created);
    }

    [Test]
    public async Task Create_ResentWithTheSameId_ReturnsTheExistingReferral()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var id = Guid.CreateVersion7();
        var payload = new { id, dentalConsultId = setup.DentalConsultId, referredFor = "Extraction", priority = "Early" };

        // Act
        var first = await admin.PostAsJsonAsync("/referrals", payload, ApiJson.Options);
        var again = await admin.PostAsJsonAsync("/referrals", payload with { referredFor = "Changed" }, ApiJson.Options);
        var listed = await (await admin.GetAsync($"/visits/{setup.VisitId}/dental/referrals")).Content
            .ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
        var otherParent = await admin.PostAsJsonAsync(
            "/referrals",
            new { id, consultId = (await SetupMedicalAsync(admin)).ConsultId, referredFor = "x" },
            ApiJson.Options
        );

        // Assert
        await Assert.That(first.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(again.StatusCode).IsEqualTo(HttpStatusCode.Created);
        await Assert.That(listed!.Count(x => ClinicSetup.ReadGuid(x, "id") == id)).IsEqualTo(1);
        await Assert.That(listed!.Single().GetProperty("referredFor").GetString()).IsEqualTo("Extraction");
        // The id belongs to a dental referral: it cannot be reused for a medical one.
        await Assert.That(otherParent.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Roles_DentalStaffWorkOnDentalReferralsOnly_AndTheReferralPagesStayAsTheyWere()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var doctor = await UserAsync(admin, "doctor");
        var pn = await UserAsync(admin, "pn");
        var nurse = await UserAsync(admin, "nurse");
        var setup = await SetupDentalAsync(admin);
        var medical = await SetupMedicalAsync(admin);
        var dentalId = await CreateDentalAsync(admin, setup, "Extraction");
        var medicalId = await CreateMedicalAsync(admin, medical.ConsultId, "Cardiology");

        // Act
        var dentistReadsDental = await dentist.GetAsync($"/referrals/{dentalId}");
        var dentistReadsMedical = await dentist.GetAsync($"/referrals/{medicalId}");
        var dentistLists = await dentist.GetAsync("/referrals");
        var dentistCreatesMedical = await PostAsync(dentist, new { consultId = medical.ConsultId, referredFor = "x" });
        var doctorCreatesDental = await PostAsync(doctor, new { dentalConsultId = setup.DentalConsultId, referredFor = "x" });
        var doctorReadsDental = await doctor.GetAsync($"/referrals/{dentalId}");
        var pnReadsDental = await pn.GetAsync($"/referrals/{dentalId}");
        var pnListsDental = await pn.GetAsync($"/visits/{setup.VisitId}/dental/referrals");
        var nurseReadsDental = await nurse.GetAsync($"/referrals/{dentalId}");
        var nurseCreatesDental = await PostAsync(nurse, new { dentalConsultId = setup.DentalConsultId, referredFor = "x" });
        var dentistEditsMedical = await DetailsAsync(dentist, medicalId, new { referredFor = "Changed" });
        var doctorEditsDental = await DetailsAsync(doctor, dentalId, new { referredFor = "Changed" });
        var doctorUpdatesState = await doctor.PatchAsJsonAsync($"/referrals/{dentalId}/state", new { id = dentalId, referralState = "Seen" }, ApiJson.Options);
        var dentistUpdatesState = await dentist.PatchAsJsonAsync($"/referrals/{dentalId}/state", new { id = dentalId, referralState = "Seen" }, ApiJson.Options);

        // Assert
        await Assert.That(dentistReadsDental.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(dentistReadsMedical.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(dentistLists.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(dentistCreatesMedical).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorCreatesDental).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorReadsDental.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(pnReadsDental.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(pnListsDental.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(nurseReadsDental.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(nurseCreatesDental).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(dentistEditsMedical).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorEditsDental).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(doctorUpdatesState.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(dentistUpdatesState.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task UpdateDetails_ChangesReasonNotesPriorityAndFacility_AndClearsTheOptionalOnes()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var setup = await SetupDentalAsync(admin);
        var id = await CreateDentalAsync(dentist, setup, "Restorative", priority: "Routine", facility: "Old clinic", notes: "old");

        // Act
        var changed = await dentist.PatchAsJsonAsync(
            $"/referrals/{id}/details",
            new { id, referredFor = " Perio ", referralNotes = " scaling ", priority = "Early", recommendedFacility = " New clinic " },
            ApiJson.Options
        );
        var body = await changed.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var cleared = await dentist.PatchAsJsonAsync($"/referrals/{id}/details", new { id, referredFor = "Perio" }, ApiJson.Options);
        var clearedBody = await cleared.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var emptyReason = await DetailsAsync(dentist, id, new { referredFor = "" });
        var badPriority = await DetailsAsync(dentist, id, new { referredFor = "x", priority = "Whenever" });
        var missing = await DetailsAsync(dentist, ClinicSetup.MissingId, new { referredFor = "x" });

        // Assert
        await Assert.That(changed.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("kind").GetString()).IsEqualTo("Dental");
        await Assert.That(body.GetProperty("referredFor").GetString()).IsEqualTo("Perio");
        await Assert.That(body.GetProperty("referralNotes").GetString()).IsEqualTo("scaling");
        await Assert.That(body.GetProperty("priority").GetString()).IsEqualTo("Early");
        await Assert.That(body.GetProperty("recommendedFacility").GetString()).IsEqualTo("New clinic");
        await Assert.That(body.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
        await Assert.That(cleared.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(clearedBody.GetProperty("referralNotes").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(clearedBody.GetProperty("priority").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(clearedBody.GetProperty("recommendedFacility").ValueKind).IsEqualTo(JsonValueKind.Null);
        await Assert.That(emptyReason).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(badPriority).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(missing).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task UpdateDetails_OnAMedicalReferral_KeepsItsConsultAndDoctor()
    {
        // Arrange
        var admin = await AdminAsync();
        var medical = await SetupMedicalAsync(admin);
        var id = await CreateMedicalAsync(admin, medical.ConsultId, "Cardiology");

        // Act
        var response = await admin.PatchAsJsonAsync(
            $"/referrals/{id}/details",
            new { id, referredFor = "Cardiology review", priority = "Urgent", recommendedFacility = "Heart centre" },
            ApiJson.Options
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("kind").GetString()).IsEqualTo("Medical");
        await Assert.That(ClinicSetup.ReadGuid(body, "consultId")).IsEqualTo(medical.ConsultId);
        await Assert.That(body.GetProperty("doctorNickname").ValueKind).IsEqualTo(JsonValueKind.String);
        await Assert.That(body.GetProperty("priority").GetString()).IsEqualTo("Urgent");
        await Assert.That(body.GetProperty("recommendedFacility").GetString()).IsEqualTo("Heart centre");
    }

    [Test]
    public async Task TheReferralUpdates_ReturnADentalReferralWithItsPatientAndVillage()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var id = await CreateDentalAsync(admin, setup, "Extraction");

        // Act
        var booth = await admin.PatchAsJsonAsync($"/referrals/{id}/booth", new { id, descriptionOfService = "extraction" }, ApiJson.Options);
        var party = await admin.PatchAsJsonAsync($"/referrals/{id}/party", new { id, presentAtReferralParty = true, followUp = true, doctorsUpdated = false }, ApiJson.Options);
        var money = await admin.PatchAsJsonAsync($"/referrals/{id}/money", new { id, amountPaidUsd = 5.5m, amountPaidRiels = 0 }, ApiJson.Options);
        var run = await admin.PatchAsJsonAsync($"/referrals/{id}/run", new { id, referralRunId = (Guid?)null }, ApiJson.Options);
        var state = await admin.PatchAsJsonAsync($"/referrals/{id}/state", new { id, referralState = "Seen" }, ApiJson.Options);
        var outcome = await admin.PatchAsJsonAsync($"/referrals/{id}/outcome", new { id, referralOutcome = "Tooth removed" }, ApiJson.Options);

        // Assert
        foreach (var response in new[] { booth, party, money, run, state, outcome })
        {
            await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
            await Assert.That(body.GetProperty("kind").GetString()).IsEqualTo("Dental");
            await Assert.That(ClinicSetup.ReadGuid(body, "visitId")).IsEqualTo(setup.VisitId);
            await Assert.That(ClinicSetup.ReadGuid(body, "dentalConsultId")).IsEqualTo(setup.DentalConsultId);
            await Assert.That(body.GetProperty("consultId").ValueKind).IsEqualTo(JsonValueKind.Null);
            await Assert.That(body.GetProperty("doctorNickname").ValueKind).IsEqualTo(JsonValueKind.Null);
            await Assert.That(body.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
            await Assert.That(body.GetProperty("priority").GetString()).IsEqualTo("Urgent");
        }

        var fetched = await (await admin.GetAsync($"/referrals/{id}")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        await Assert.That(fetched.GetProperty("referralState").GetString()).IsEqualTo("Seen");
        await Assert.That(fetched.GetProperty("referralOutcome").GetString()).IsEqualTo("Tooth removed");
        await Assert.That(fetched.GetProperty("descriptionOfService").GetString()).IsEqualTo("extraction");
    }

    [Test]
    public async Task ABillOnADentalReferral_ShowsTheRightPatientInThePnLedger()
    {
        // Arrange
        var admin = await AdminAsync();
        var suffix = ClinicSetup.Suffix();
        var member = await admin.PostAsJsonAsync(
            "/auth/users",
            new { userName = $"dental_ledger_{suffix}", password = ClinicApi.Password, nickname = $"Dental ledger {suffix}", roles = new[] { "member" } },
            ApiJson.Options
        );
        member.EnsureSuccessStatusCode();
        var memberId = ClinicSetup.ReadGuid(await member.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        var setup = await SetupDentalAsync(admin);
        var id = await CreateDentalAsync(admin, setup, "Extraction");

        // Act
        var money = await admin.PatchAsJsonAsync($"/referrals/{id}/money", new { id, amountPaidUsd = 12m, amountPaidRiels = 0, memberWhoPaidId = memberId }, ApiJson.Options);
        var ledger = await (await admin.GetAsync("/pn-ledger")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var entry = ledger.GetProperty("entries").EnumerateArray().First(x => x.GetProperty("referralId").ValueKind == JsonValueKind.String && ClinicSetup.ReadGuid(x, "referralId") == id);

        // Assert
        await Assert.That(money.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(entry.GetProperty("patientName").GetString()).IsEqualTo(setup.PatientName);
    }

    [Test]
    public async Task Pdf_OfADentalReferral_DownloadsWithoutAConsultSection()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var doctor = await UserAsync(admin, "doctor");
        var nurse = await UserAsync(admin, "nurse");
        var setup = await SetupDentalAsync(admin, chiefComplaint: "toothache", diagnoses: ["Dental caries"]);
        var id = await CreateDentalAsync(admin, setup, "Extraction", priority: "Urgent", facility: "Provincial Dental Clinic");
        var withoutConsultDetails = await SetupDentalAsync(admin);
        var plainId = await CreateDentalAsync(admin, withoutConsultDetails, "Other");

        // Act
        var byDentist = await dentist.GetAsync($"/referrals/{id}/pdf");
        var bytes = await byDentist.Content.ReadAsByteArrayAsync();
        var byDoctor = await doctor.GetAsync($"/referrals/{id}/pdf");
        var byNurse = await nurse.GetAsync($"/referrals/{id}/pdf");
        var plain = await admin.GetAsync($"/referrals/{plainId}/pdf");

        // Assert
        await Assert.That(byDentist.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(byDentist.Content.Headers.ContentType?.MediaType).IsEqualTo("application/pdf");
        await Assert.That(Encoding.ASCII.GetString(bytes, 0, 4)).IsEqualTo("%PDF");
        await Assert.That(byDentist.Content.Headers.ContentDisposition?.FileName?.Trim('"')).StartsWith($"referral{id}_report_");
        await Assert.That(byDoctor.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(byNurse.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
        await Assert.That(plain.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Pdf_OfAMedicalReferral_StillWorksAndADentistCannotDownloadIt()
    {
        // Arrange
        var admin = await AdminAsync();
        var dentist = await UserAsync(admin, "dentist");
        var medical = await SetupMedicalAsync(admin);
        var id = await CreateMedicalAsync(admin, medical.ConsultId, "Cardiology");

        // Act
        var asAdmin = await admin.GetAsync($"/referrals/{id}/pdf");
        var asDentist = await dentist.GetAsync($"/referrals/{id}/pdf");

        // Assert
        await Assert.That(asAdmin.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(Encoding.ASCII.GetString(await asAdmin.Content.ReadAsByteArrayAsync(), 0, 4)).IsEqualTo("%PDF");
        await Assert.That(asDentist.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task TheDentalEndpoints_NoLongerCarryReferralFields()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);

        // Act: the old fields are unknown to the request and are not stored.
        var saved = await admin.PutAsJsonAsync(
            $"/visits/{setup.VisitId}/dental",
            new
            {
                chiefComplaint = "pain",
                referredFor = "Restorative",
                referralPriority = "Early",
                referralNotes = "notes",
                recommendedFacility = "Clinic",
            },
            ApiJson.Options
        );
        var put = await saved.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var get = await (await admin.GetAsync($"/visits/{setup.VisitId}/dental")).Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var referrals = await (await admin.GetAsync($"/visits/{setup.VisitId}/dental/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        // Assert
        await Assert.That(saved.StatusCode).IsEqualTo(HttpStatusCode.OK);
        foreach (var body in new[] { put, get })
        {
            foreach (var name in new[] { "referredFor", "referralPriority", "referralNotes", "recommendedFacility" })
            {
                await Assert.That(body.TryGetProperty(name, out _)).IsFalse().Because($"dental consult must not carry {name}");
            }
        }

        await Assert.That(referrals!.Count).IsEqualTo(0);
    }

    [Test]
    public async Task SavingTheDentalConsultAgain_KeepsItsReferrals()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var id = await CreateDentalAsync(admin, setup, "Extraction");

        // Act: PUT replaces the consult, not the referrals made from it.
        var saved = await admin.PutAsJsonAsync($"/visits/{setup.VisitId}/dental", new { chiefComplaint = "changed" }, ApiJson.Options);
        var listed = await (await admin.GetAsync($"/visits/{setup.VisitId}/dental/referrals")).Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);

        // Assert
        await Assert.That(saved.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(listed!.Select(x => ClinicSetup.ReadGuid(x, "id"))).IsEquivalentTo([id]);
    }

    [Test]
    public async Task DeletingAVisitWithADentalReferral_IsRefused()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var id = await CreateDentalAsync(admin, setup, "Extraction");

        // Act
        var response = await admin.DeleteAsync($"/visits/{setup.VisitId}");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
        await Assert.That((await admin.GetAsync($"/referrals/{id}")).StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task TheFhirExport_IncludesDentalAndMedicalReferralsOfAVisit()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var dentalId = await CreateDentalAsync(admin, setup, "Extraction");
        var consultId = await ClinicSetup.CreateConsultAsync(admin, setup.VisitId, "fhir");
        var medicalId = await CreateMedicalAsync(admin, consultId, "Cardiology");

        // Act
        var response = await admin.GetAsync($"/fhir/r4/Patient/{setup.PatientId}/$everything");
        var text = await response.Content.ReadAsStringAsync();

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(text).Contains($"ServiceRequest/{dentalId}");
        await Assert.That(text).Contains($"ServiceRequest/{medicalId}");
    }

    [Test]
    public async Task TheDatabase_RefusesAReferralWithoutExactlyOneParentMatchingItsKind()
    {
        // Arrange
        var admin = await AdminAsync();
        var setup = await SetupDentalAsync(admin);
        var medical = await SetupMedicalAsync(admin);
        await using var connection = new NpgsqlConnection(await fixture.App.GetConnectionStringAsync("sabai"));
        await connection.OpenAsync();

        // Act
        var neither = await InsertAsync(connection, setup.VisitId, "Medical", null, null);
        var both = await InsertAsync(connection, setup.VisitId, "Dental", medical.ConsultId, setup.DentalConsultId);
        var dentalWithConsult = await InsertAsync(connection, setup.VisitId, "Dental", medical.ConsultId, null);
        var medicalWithDental = await InsertAsync(connection, setup.VisitId, "Medical", null, setup.DentalConsultId);
        var valid = await InsertAsync(connection, setup.VisitId, "Dental", null, setup.DentalConsultId);

        // Assert
        foreach (var violation in new[] { neither, both, dentalWithConsult, medicalWithDental })
        {
            await Assert.That(violation).IsEqualTo(PostgresErrorCodes.CheckViolation);
        }

        await Assert.That(valid).IsNull();
    }

    private static async Task<string?> InsertAsync(NpgsqlConnection connection, Guid visitId, string kind, Guid? consultId, Guid? dentalConsultId)
    {
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO "Referrals" ("Id", "Kind", "VisitId", "ConsultId", "DentalConsultId", "ReferredFor", "ReferralState",
                                     "CreatedAt", "UpdatedAt", "PresentAtReferralParty", "FollowUp", "DoctorsUpdated")
            VALUES (@id, @kind, @visit, @consult, @dental, 'check', 'New', now(), now(), false, false, false)
            """,
            connection
        );
        command.Parameters.AddWithValue("id", Guid.CreateVersion7());
        command.Parameters.AddWithValue("kind", kind);
        command.Parameters.AddWithValue("visit", visitId);
        command.Parameters.AddWithValue("consult", (object?)consultId ?? DBNull.Value);
        command.Parameters.AddWithValue("dental", (object?)dentalConsultId ?? DBNull.Value);
        try
        {
            await command.ExecuteNonQueryAsync();
            return null;
        }
        catch (PostgresException ex)
        {
            return ex.SqlState;
        }
    }

    private static async Task<HttpStatusCode> PostAsync(HttpClient client, object body) =>
        (await client.PostAsJsonAsync("/referrals", body, ApiJson.Options)).StatusCode;

    private static async Task<HttpStatusCode> DetailsAsync(HttpClient client, Guid id, object body)
    {
        var json = JsonSerializer.SerializeToElement(body, ApiJson.Options);
        var withId = new Dictionary<string, JsonElement> { ["id"] = JsonSerializer.SerializeToElement(id) };
        foreach (var property in json.EnumerateObject())
        {
            withId[property.Name] = property.Value;
        }

        return (await client.PatchAsJsonAsync($"/referrals/{id}/details", withId, ApiJson.Options)).StatusCode;
    }

    private async Task<HttpClient> AdminAsync()
    {
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        return client;
    }

    private async Task<HttpClient> UserAsync(HttpClient admin, string role)
    {
        var userName = $"{role}_dref_{ClinicSetup.Suffix()}";
        var created = await admin.PostAsJsonAsync(
            "/auth/users",
            new { userName, password = ClinicApi.Password, nickname = $"{role} {userName}", roles = new[] { role } },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        var client = fixture.CreateApiClient();
        await client.LoginAsync(userName, ClinicApi.Password);
        return client;
    }

    private sealed record Dental(
        Guid PatientId,
        string PatientName,
        Guid VisitId,
        Guid VillageId,
        string VillageCode,
        Guid DentalConsultId
    );

    private sealed record Medical(string PatientName, Guid VisitId, Guid ConsultId);

    private async Task<Dental> SetupDentalAsync(
        HttpClient admin,
        string? chiefComplaint = null,
        string[]? diagnoses = null
    )
    {
        var suffix = ClinicSetup.Suffix();
        var code = $"D{suffix.ToUpperInvariant()}";
        var villageId = await ClinicSetup.CreateVillageAsync(admin, code);
        var name = $"Dental referral {suffix}";
        var (patientId, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, name);
        var saved = await admin.PutAsJsonAsync($"/visits/{visitId}/dental", new { chiefComplaint, diagnoses }, ApiJson.Options);
        saved.EnsureSuccessStatusCode();
        var dentalId = ClinicSetup.ReadGuid(await saved.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        return new Dental(patientId, name, visitId, villageId, code, dentalId);
    }

    private async Task<Medical> SetupMedicalAsync(HttpClient admin)
    {
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(admin, $"M{suffix.ToUpperInvariant()}");
        var name = $"Medical referral {suffix}";
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(admin, villageId, name);
        var consultId = await ClinicSetup.CreateConsultAsync(admin, visitId, $"refer {suffix}");
        return new Medical(name, visitId, consultId);
    }

    private static async Task<Guid> CreateDentalAsync(
        HttpClient client,
        Dental setup,
        string referredFor,
        string priority = "Urgent",
        string? facility = null,
        string? notes = null
    )
    {
        var response = await client.PostAsJsonAsync(
            "/referrals",
            new { dentalConsultId = setup.DentalConsultId, referredFor, priority, recommendedFacility = facility, referralNotes = notes },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
    }

    private static async Task<Guid> CreateMedicalAsync(HttpClient client, Guid consultId, string referredFor)
    {
        var response = await client.PostAsJsonAsync("/referrals", new { consultId, referredFor }, ApiJson.Options);
        response.EnsureSuccessStatusCode();
        return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
    }
}
