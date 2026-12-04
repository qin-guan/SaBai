using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Auth;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class UserAdminTests(AppFixture fixture)
{
    [Test]
    public async Task List_IncludesSeededAdmin()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.GetAsync("/auth/users");
        var body = await response.Content.ReadAsStringAsync();

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body).Contains(ClinicApi.AdminEmail);
    }

    [Test]
    public async Task Get_SignedInAdmin_ReturnsEmail()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var me = await client.WhoAmIAsync();

        // Act
        var response = await client.GetAsync($"/auth/users/{me.Id}");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("email").GetString()).IsEqualTo(ClinicApi.AdminEmail);
    }

    [Test]
    public async Task Patch_Nickname_IsReturnedOnGet()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var nickname = $"Nick {suffix}";
        var created = await client.PostAsJsonAsync(
            "/auth/users",
            new
            {
                userName = $"user{suffix}",
                email = $"user-{suffix}@sabai.test",
                password = ClinicApi.Password,
                nickname = "Before",
            },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        var createdBody = await created.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var id = createdBody.GetProperty("id").GetGuid();

        // Act
        var patched = await client.PatchAsJsonAsync(
            $"/auth/users/{id}",
            new { nickname },
            ApiJson.Options
        );
        var fetched = await client.GetAsync($"/auth/users/{id}");
        var body = await fetched.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);

        // Assert
        await Assert.That(patched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(fetched.StatusCode).IsEqualTo(HttpStatusCode.OK);
        await Assert.That(body.GetProperty("nickname").GetString()).IsEqualTo(nickname);
    }

    [Test]
    public async Task Login_EmptyPassword_ReturnsBadRequest()
    {
        // Arrange
        var client = fixture.CreateApiClient();

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/login",
            new { userName = "admin", password = "" },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Login_UnknownUser_ReturnsUnauthorized()
    {
        // Arrange
        var client = fixture.CreateApiClient();

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/login",
            new { userName = $"missing-{ClinicSetup.Suffix()}", password = ClinicApi.Password },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Lock_AsMember_ReturnsForbidden()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync(ClinicApi.DoctorEmail);

        // Act
        var response = await client.PostAsync($"/auth/users/{Guid.NewGuid()}/lock", null);

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Create_DuplicateAdminEmail_ReturnsConflict()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/users",
            new
            {
                userName = $"dup{ClinicSetup.Suffix()}",
                email = ClinicApi.AdminEmail,
                password = ClinicApi.Password,
            },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task BulkCreate_ValidRows_CreatesEveryUser()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();
        var tag = $"Bulk {suffix}";

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/users/bulk",
            new
            {
                users = new object[]
                {
                    new
                    {
                        userName = $"bulk-a-{suffix}",
                        email = $"bulk-a-{suffix}@sabai.test",
                        password = ClinicApi.Password,
                        nickname = "Bulk A",
                        roles = new[] { "nurse", "doctor" },
                        tags = new[] { tag },
                    },
                    new
                    {
                        userName = $"bulk-b-{suffix}",
                        password = ClinicApi.Password,
                        tags = new[] { tag },
                    },
                },
            },
            ApiJson.Options
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
        var login = await fixture
            .CreateApiClient()
            .PostAsJsonAsync(
                "/auth/login",
                new { userName = $"bulk-b-{suffix}", password = ClinicApi.Password },
                ApiJson.Options
            );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.OK);
        var created = body.GetProperty("users").EnumerateArray().ToList();
        await Assert.That(created.Count).IsEqualTo(2);
        await Assert.That(created[0].GetProperty("nickname").GetString()).IsEqualTo("Bulk A");
        await Assert
            .That(created[0].GetProperty("roles").EnumerateArray().Select(x => x.GetString()))
            .IsEquivalentTo(["doctor", "nurse"]);
        await Assert.That(created[0].GetProperty("tags")[0].GetString()).IsEqualTo(tag);
        await Assert.That(created[1].GetProperty("userName").GetString()).IsEqualTo($"bulk-b-{suffix}");
        await Assert.That(created[1].GetProperty("nickname").GetString()).IsEqualTo($"bulk-b-{suffix}");
        await Assert.That(created[1].GetProperty("roles")[0].GetString()).IsEqualTo("member");
        await Assert.That(created[1].GetProperty("tags")[0].GetString()).IsEqualTo(tag);
        await Assert.That(login.StatusCode).IsEqualTo(HttpStatusCode.OK);
    }

    [Test]
    public async Task BulkCreate_OneRejectedRow_CreatesNoUsersAndNamesTheRow()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();
        var suffix = ClinicSetup.Suffix();

        // Act: the third row repeats the first row's username, the fourth an existing email.
        var response = await client.PostAsJsonAsync(
            "/auth/users/bulk",
            new
            {
                users = new object[]
                {
                    new { userName = $"bulk-ok-{suffix}", password = ClinicApi.Password },
                    new { userName = $"bulk-ok2-{suffix}", password = ClinicApi.Password },
                    new { userName = $"bulk-ok-{suffix}", password = ClinicApi.Password },
                    new
                    {
                        userName = $"bulk-dup-{suffix}",
                        email = ClinicApi.AdminEmail,
                        password = ClinicApi.Password,
                    },
                },
            },
            ApiJson.Options
        );
        var body = await response.Content.ReadAsStringAsync();
        var list = await (await client.GetAsync("/auth/users")).Content.ReadAsStringAsync();

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
        await Assert.That(body).Contains("users[2]");
        await Assert.That(body).Contains("users[3]");
        await Assert.That(body).DoesNotContain("users[0]");
        await Assert.That(list).DoesNotContain($"bulk-ok-{suffix}");
        await Assert.That(list).DoesNotContain($"bulk-ok2-{suffix}");
    }

    [Test]
    public async Task BulkCreate_InvalidRole_ReturnsBadRequest()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/users/bulk",
            new
            {
                users = new object[]
                {
                    new
                    {
                        userName = $"bulk-role-{ClinicSetup.Suffix()}",
                        password = ClinicApi.Password,
                        roles = new[] { "wizard" },
                    },
                },
            },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task BulkCreate_AsDoctor_ReturnsForbidden()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync(ClinicApi.DoctorEmail);

        // Act
        var response = await client.PostAsJsonAsync(
            "/auth/users/bulk",
            new { users = new object[] { new { userName = "nope", password = ClinicApi.Password } } },
            ApiJson.Options
        );

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Get_MissingUser_ReturnsNotFound()
    {
        // Arrange
        var client = fixture.CreateApiClient();
        await client.LoginAsync();

        // Act
        var response = await client.GetAsync("/auth/users/00000000-0000-0000-0000-000000000099");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task WhoAmI_WithoutToken_ReturnsUnauthorized()
    {
        // Arrange
        var client = fixture.CreateApiClient();

        // Act
        var response = await client.GetAsync("/auth/whoami");

        // Assert
        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }
}
