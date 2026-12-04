using System.Data.Common;
using System.Net.Http.Json;
using System.Text.Json;
using Qdrant.Client;
using Qdrant.Client.Grpc;
using SaBai.API.Domain;
using SaBai.API.Endpoints.Faces.Reindex;
using SaBai.Tests.Support;
using static Qdrant.Client.Grpc.Conditions;

namespace SaBai.Tests.Patients;

/// <summary>
/// <c>POST /faces/reindex</c>: an admin has the API enrol stored patient photos in face search.
/// The tests have no photo of a real face, so a photo that should be enrolled shows up as "no
/// usable face", and "already enrolled" is checked with an embedding written straight to Qdrant.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class FaceReindexTests(AppFixture fixture)
{
    private const string Collection = "faces";
    private const string PersonIdField = "person_id";

    [Test]
    [Arguments("POST")]
    [Arguments("GET")]
    public async Task Reindex_AsNonAdmin_ReturnsForbidden(string method)
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync(ClinicApi.DoctorEmail);

        // Act
        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), "/faces/reindex"));

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Reindex_EnrolsOnlyConsentingPatientsWithoutAFace()
    {
        // Arrange
        var client = await fixture.CreateApiClient().LoginAsync();
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var toEnrol = await PatientWithPhotoAsync(client, villageId, consent: true);
        var alreadyEnrolled = await PatientWithPhotoAsync(client, villageId, consent: true);
        var withoutConsent = await PatientWithPhotoAsync(client, villageId, consent: false);
        using var qdrant = await CreateQdrantClientAsync();
        await EnsureCollectionAsync(qdrant);
        await StoreFaceAsync(qdrant, $"patient:{alreadyEnrolled}");

        // Act
        var started = await client.PostAsync("/faces/reindex", null);
        var status = await WaitForEndAsync(client);
        // A second run right after must not add faces for patients who have one.
        await client.PostAsync("/faces/reindex", null);
        var second = await WaitForEndAsync(client);

        // Assert
        await Assert.That(started.StatusCode).IsEqualTo(HttpStatusCode.Accepted);
        await Assert.That(status.State).IsEqualTo(FaceReindexState.Completed);
        await Assert.That(status.Error).IsNull();
        await Assert.That(status.StartedBy).IsEqualTo("admin");
        await Assert.That(status.Processed).IsEqualTo(status.Total);
        await Assert.That(status.Total).IsGreaterThanOrEqualTo(3);
        await Assert.That(status.AlreadyIndexed).IsGreaterThanOrEqualTo(1);
        await Assert.That(status.NoConsent).IsGreaterThanOrEqualTo(1);
        // The sample photo has no face: the consenting patient got as far as face detection.
        await Assert.That(status.Failures.Any(x => x.PatientId == toEnrol && x.Reason.Contains("face"))).IsTrue();
        await Assert.That(status.Failures.Any(x => x.PatientId == withoutConsent || x.PatientId == alreadyEnrolled)).IsFalse();
        await Assert.That(await CountFacesAsync(qdrant, $"patient:{withoutConsent}")).IsEqualTo(0UL);
        await Assert.That(await CountFacesAsync(qdrant, $"patient:{alreadyEnrolled}")).IsEqualTo(1UL);
        // Found in the store, so the patient is now flagged as having a face.
        await Assert.That(await HasFaceAsync(client, alreadyEnrolled)).IsTrue();
        await Assert.That(await HasFaceAsync(client, withoutConsent)).IsFalse();
        await Assert.That(second.State).IsEqualTo(FaceReindexState.Completed);
        await qdrant.DeleteAsync(Collection, MatchKeyword(PersonIdField, $"patient:{alreadyEnrolled}"));
    }

    private static async Task<Guid> PatientWithPhotoAsync(HttpClient client, Guid villageId, bool consent)
    {
        var (patientId, _) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        using var content = new MultipartFormDataContent();
        content.Add(SampleFiles.Part(SampleFiles.Png(), "image/png"), "image", "photo.png");
        (await client.PutAsync($"/patients/{patientId}/photo", content)).EnsureSuccessStatusCode();
        if (consent)
        {
            var response = await client.PostAsJsonAsync(
                $"/patients/{patientId}/consents",
                new { consentType = ConsentType.BiometricFaceRecognition, granted = true },
                ApiJson.Options
            );
            response.EnsureSuccessStatusCode();
        }

        return patientId;
    }

    private static async Task<FaceReindexStatus> WaitForEndAsync(HttpClient client)
    {
        // The first run may have to download the face models.
        var deadline = DateTimeOffset.UtcNow.AddMinutes(5);
        while (true)
        {
            var status = await client.GetFromJsonAsync<FaceReindexStatus>("/faces/reindex", ApiJson.Options);
            if (status!.State != FaceReindexState.Running)
            {
                return status;
            }

            if (DateTimeOffset.UtcNow > deadline)
            {
                throw new TimeoutException("The face re-index did not finish in time.");
            }

            await Task.Delay(500);
        }
    }

    private static async Task<bool> HasFaceAsync(HttpClient client, Guid patientId)
    {
        var patient = await client.GetFromJsonAsync<JsonElement>($"/patients/{patientId}", ApiJson.Options);
        return patient.GetProperty("hasFace").GetBoolean();
    }

    private async Task<QdrantClient> CreateQdrantClientAsync()
    {
        var connection = new DbConnectionStringBuilder
        {
            ConnectionString = await fixture.App.GetConnectionStringAsync("qdrant"),
        };
        return new QdrantClient(
            new Uri((string)connection["Endpoint"]),
            apiKey: connection.TryGetValue("Key", out var key) ? (string)key : null
        );
    }

    /// <summary>The API creates the collection once its models load; the tests may get there first.</summary>
    private static async Task EnsureCollectionAsync(QdrantClient qdrant)
    {
        if (await qdrant.CollectionExistsAsync(Collection))
        {
            return;
        }

        try
        {
            await qdrant.CreateCollectionAsync(
                Collection,
                new VectorParams { Size = 512, Distance = Distance.Cosine }
            );
        }
        catch (Grpc.Core.RpcException)
        {
            // Created by the API in the meantime.
            if (!await qdrant.CollectionExistsAsync(Collection))
            {
                throw;
            }
        }
    }

    private static async Task StoreFaceAsync(QdrantClient qdrant, string personId)
    {
        var embedding = new float[512];
        for (var i = 0; i < embedding.Length; i++)
        {
            embedding[i] = Random.Shared.NextSingle() - 0.5f;
        }

        await qdrant.UpsertAsync(
            Collection,
            [
                new PointStruct
                {
                    Id = Guid.NewGuid(),
                    Vectors = embedding,
                    Payload =
                    {
                        [PersonIdField] = personId,
                        ["created_at"] = DateTimeOffset.UtcNow.ToString("O"),
                    },
                },
            ]
        );
    }

    private static Task<ulong> CountFacesAsync(QdrantClient qdrant, string personId) =>
        qdrant.CountAsync(Collection, MatchKeyword(PersonIdField, personId), exact: true);
}
