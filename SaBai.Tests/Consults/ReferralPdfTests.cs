using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SaBai.API.Endpoints.Referrals.Pdf.Get;
using SaBai.Tests.Support;

namespace SaBai.Tests.Consults;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class ReferralPdfTests(AppFixture fixture)
{
    [Test]
    public async Task GetPdf_ReturnsPdfWithDownloadHeaders()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateReferralAsync(client);

        // Act
        var response = await client.GetAsync($"/referrals/{id}/pdf");
        var bytes = await response.Content.ReadAsByteArrayAsync();

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(response.Content.Headers.ContentType?.MediaType).IsEqualTo("application/pdf");
        await Assert.That(Encoding.ASCII.GetString(bytes, 0, 4)).IsEqualTo("%PDF");
        var disposition = response.Content.Headers.ContentDisposition;
        await Assert.That(disposition?.DispositionType).IsEqualTo("attachment");
        await Assert.That(response.Headers.CacheControl?.NoStore).IsTrue();
        await Assert.That(disposition?.FileName?.Trim('"')).StartsWith("referral");
        await Assert.That(disposition?.FileName?.Trim('"')).EndsWith(".pdf");
    }

    [Test]
    public async Task GetPdf_MissingReferral_ReturnsNotFound()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.GetAsync($"/referrals/{ClinicSetup.MissingId}/pdf");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetPdf_WithoutToken_ReturnsUnauthorized()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateReferralAsync(client);
        var anonymous = fixture.CreateApiClient();

        // Act
        var response = await anonymous.GetAsync($"/referrals/{id}/pdf");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task GetPdf_AsNurse_ReturnsForbidden()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var id = await CreateReferralAsync(admin);
        var userName = $"nurse_pdf_{ClinicSetup.Suffix()}";
        const string password = "Password123!";
        var created = await admin.PostAsJsonAsync(
            "/auth/users",
            new
            {
                userName,
                password,
                nickname = "Nurse",
                roles = new[] { "nurse" },
            },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        var nurse = fixture.CreateApiClient();
        await nurse.LoginAsync(userName, password);

        // Act
        var response = await nurse.GetAsync($"/referrals/{id}/pdf");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task GetPdf_AsPn_ReturnsPdf()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var id = await CreateReferralAsync(admin);
        var userName = $"pn_pdf_{ClinicSetup.Suffix()}";
        const string password = "Password123!";
        var created = await admin.PostAsJsonAsync(
            "/auth/users",
            new
            {
                userName,
                password,
                nickname = "PN",
                roles = new[] { "pn" },
            },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        var pn = fixture.CreateApiClient();
        await pn.LoginAsync(userName, password);

        // Act
        var response = await pn.GetAsync($"/referrals/{id}/pdf");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(response.Content.Headers.ContentType?.MediaType).IsEqualTo("application/pdf");
    }

    [Test]
    public async Task GetPdf_WithBoothFieldsAndKhmerText_ReturnsPdf()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var id = await CreateReferralAsync(client);
        var booth = await client.PatchAsJsonAsync(
            $"/referrals/{id}/booth",
            new
            {
                id,
                guardiansContacted = "Yes",
                classOfService = "ImagingDiagnostics",
                descriptionOfService = "Echocardiogram",
                patientSummaryFromScreening = "អ្នកជំងឺស្រី ឈឺទ្រូង",
                remarksAtBooth = "ពិនិត្យបន្ត",
            },
            ApiJson.Options
        );
        booth.EnsureSuccessStatusCode();

        // Act
        var response = await client.GetAsync($"/referrals/{id}/pdf");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task Create_WithKhmerAndEmptyOptionalFields_StartsWithPdfHeader()
    {
        // Arrange
        var full = Content(
            "សុខ តារា (Sok Dara)",
            "ផ្នែកធ្មេញ",
            "ក្អករយៈពេល ៣ ថ្ងៃ",
            [new ReferralPdfDiagnosis("Respiratory", "ក្អកស្រួចស្រាវ"), new ReferralPdfDiagnosis(null, "Headache")]
        );
        var sparse = full with
        {
            DrugAllergy = null,
            PhoneNumber = null,
            ReferralNotes = null,
            ClinicReferredTo = null,
            ClassOfService = null,
            GuardiansContacted = null,
            DescriptionOfService = null,
            PatientSummaryFromScreening = null,
            RemarksAtBooth = null,
            Consult = full.Consult! with
            {
                Before = [new("Past medical history", null), new("Consultation", null)],
                Diagnoses = [],
                After = [new("Plan", null), new("Remarks", null)],
            },
        };
        var noConsult = full with { Consult = null, Priority = "Urgent", RecommendedFacility = "Provincial Hospital" };

        // Act
        var a = PdfDocument.Create(full);
        var b = PdfDocument.Create(sparse);
        var c = PdfDocument.Create(noConsult);

        // Assert
        await Assert.That(Encoding.ASCII.GetString(a, 0, 4)).IsEqualTo("%PDF");
        await Assert.That(Encoding.ASCII.GetString(b, 0, 4)).IsEqualTo("%PDF");
        await Assert.That(Encoding.ASCII.GetString(c, 0, 4)).IsEqualTo("%PDF");
    }

    private static ReferralPdfContent Content(
        string name,
        string referredFor,
        string consultation,
        IReadOnlyList<ReferralPdfDiagnosis> diagnoses
    ) =>
        new(
            "PC0012",
            name,
            "Prey Chhor",
            "Female",
            "15 Mar 1981",
            45,
            "NKDA",
            "22 Jun 2026",
            referredFor,
            "Murmur heard.\nPlease arrange echo.",
            "Provincial Hospital",
            "Imaging / Diagnostics",
            "Yes",
            "Echocardiogram",
            "អ្នកជំងឺស្រី ឈឺទ្រូង",
            "Follow up next week",
            new ReferralPdfConsult(
                "Consultation",
                "22 Jun 2026",
                "Dr Test",
                [new("Past medical history", "Hypertension"), new("Consultation", consultation)],
                diagnoses,
                [new("Plan", "Refer for echo"), new("Remarks", "None")]
            ),
            PhoneNumber: "012 345 678"
        );

    private static async Task<Guid> CreateReferralAsync(HttpClient client)
    {
        var suffix = ClinicSetup.Suffix();
        var villageId = await ClinicSetup.CreateVillageAsync(client, $"R{suffix}");
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId, $"Pdf {suffix}");
        var consultId = await ClinicSetup.CreateConsultAsync(client, visitId, $"pdf {suffix}");
        var created = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = "Cardiology", referralNotes = "Murmur heard" },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        return ClinicSetup.ReadGuid(
            await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options),
            "id"
        );
    }
}
