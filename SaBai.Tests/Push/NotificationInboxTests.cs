using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Push;

[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
public sealed class NotificationInboxTests(AppFixture fixture)
{
    // Other tests create referrals at the same time, and every PN is told about each one, so
    // these tests look only at the notifications of the referrals they made.

    [Test]
    public async Task NewReferral_IsKeptInEveryPnsInbox_AndNoOneElses()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var pn = await CreatePnAsync(admin);
        var doctor = fixture.CreateApiClient();
        await doctor.LoginAsync(ClinicApi.DoctorEmail);

        // Act
        var referralId = await CreateReferralAsync(admin);
        var pnInbox = await InboxAsync(pn);
        var doctorInbox = await InboxAsync(doctor);

        // Assert
        var item = pnInbox.Items.SingleOrDefault(x => x.Url == $"/referrals/{referralId}");
        await Assert.That(item).IsNotNull();
        await Assert.That(item!.Kind).IsEqualTo("referral");
        await Assert.That(item.Title).IsEqualTo("New referral");
        await Assert.That(item.ReadAt).IsNull();
        await Assert.That(pnInbox.UnreadCount).IsGreaterThanOrEqualTo(1);
        await Assert.That(doctorInbox.Items.Any(x => x.Url == $"/referrals/{referralId}")).IsFalse();
    }

    [Test]
    public async Task MarkRead_ByIds_UpTo_AndAll_OnlyTouchesYourOwn()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var pn = await CreatePnAsync(admin);
        var otherPn = await CreatePnAsync(admin);
        var referrals = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            referrals.Add(await CreateReferralAsync(admin));
        }

        var mine = Of(await InboxAsync(pn, "?limit=200"), referrals);
        var others = Of(await InboxAsync(otherPn, "?limit=200"), referrals);

        // Act
        var byIds = await pn.PostAsJsonAsync(
            "/notifications/read",
            new { ids = new[] { mine[0].Id, others[0].Id } },
            ApiJson.Options
        );
        var afterIds = Of(await InboxAsync(pn, "?limit=200"), referrals);
        await pn.PostAsJsonAsync("/notifications/read", new { upTo = mine[1].Id }, ApiJson.Options);
        var afterUpTo = Of(await InboxAsync(pn, "?limit=200"), referrals);
        await pn.PostAsJsonAsync("/notifications/read", new { }, ApiJson.Options);
        var afterAll = Of(await InboxAsync(pn, "?limit=200"), referrals);
        var othersAfter = Of(await InboxAsync(otherPn, "?limit=200"), referrals);

        // Assert
        await Assert.That(byIds.StatusCode).IsEqualTo(HttpStatusCode.NoContent);
        await Assert.That(mine.All(x => x.ReadAt is null)).IsTrue();
        await Assert.That(ReadPattern(afterIds)).IsEqualTo("read,unread,unread");
        await Assert.That(ReadPattern(afterUpTo)).IsEqualTo("read,read,unread");
        await Assert.That(afterAll.All(x => x.ReadAt is not null)).IsTrue();
        await Assert.That(othersAfter.All(x => x.ReadAt is null)).IsTrue();
    }

    [Test]
    public async Task List_PagesNewestFirst()
    {
        // Arrange
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var pn = await CreatePnAsync(admin);
        var first = await CreateReferralAsync(admin);
        var second = await CreateReferralAsync(admin);
        var all = await InboxAsync(pn, "?limit=200");
        var secondItem = all.Items.Single(x => x.Url == $"/referrals/{second}");

        // Act
        var newest = await InboxAsync(pn, "?limit=1");
        var older = await InboxAsync(pn, $"?limit=200&before={secondItem.Id}");
        var tooMany = await pn.GetAsync("/notifications?limit=201");

        // Assert
        await Assert.That(all.Items.Select(x => x.Id)).IsOrderedByDescending(x => x);
        await Assert.That(newest.Items).HasSingleItem();
        await Assert.That(newest.HasMore).IsTrue();
        await Assert.That(older.Items.Any(x => x.Url == $"/referrals/{first}")).IsTrue();
        await Assert.That(older.Items.All(x => x.Id.CompareTo(secondItem.Id) < 0)).IsTrue();
        await Assert.That(tooMany.StatusCode).IsEqualTo(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task List_SignedOut_IsUnauthorized()
    {
        var response = await fixture.CreateApiClient().GetAsync("/notifications");

        await Assert.That(response.StatusCode).IsEqualTo(HttpStatusCode.Unauthorized);
    }

    /// <summary>A new staff user with only the PN role, signed in.</summary>
    private async Task<HttpClient> CreatePnAsync(HttpClient admin)
    {
        var suffix = ClinicSetup.Suffix();
        var userName = $"pn_inbox_{suffix}";
        const string password = "Password123!";
        var created = await admin.PostAsJsonAsync(
            "/auth/users",
            new
            {
                userName,
                password,
                nickname = $"PN {suffix}",
                roles = new[] { "pn" },
            },
            ApiJson.Options
        );
        created.EnsureSuccessStatusCode();
        var client = fixture.CreateApiClient();
        await client.LoginAsync(userName, password);
        return client;
    }

    private static async Task<Guid> CreateReferralAsync(HttpClient client)
    {
        var villageId = await ClinicSetup.CreateVillageAsync(client);
        var (_, visitId) = await ClinicSetup.RegisterPatientAsync(client, villageId);
        var consultId = await ClinicSetup.CreateConsultAsync(client, visitId);
        var response = await client.PostAsJsonAsync(
            "/referrals",
            new { consultId, referredFor = $"eye clinic {ClinicSetup.Suffix()}" },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        return ClinicSetup.ReadGuid(
            await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options),
            "id"
        );
    }

    /// <summary>The notifications about these referrals, in the order the referrals were made.</summary>
    private static List<InboxItem> Of(Inbox inbox, List<Guid> referrals) =>
        [.. referrals.Select(id => inbox.Items.Single(x => x.Url == $"/referrals/{id}"))];

    private static string ReadPattern(IEnumerable<InboxItem> items) =>
        string.Join(",", items.Select(x => x.ReadAt is null ? "unread" : "read"));

    private static async Task<Inbox> InboxAsync(HttpClient client, string query = "") =>
        (await client.GetFromJsonAsync<Inbox>($"/notifications{query}", ApiJson.Options))!;

    private sealed record Inbox(List<InboxItem> Items, int UnreadCount, bool HasMore);

    private sealed record InboxItem(
        Guid Id,
        string Kind,
        string Title,
        string? Body,
        string? Url,
        DateTimeOffset CreatedAt,
        DateTimeOffset? ReadAt
    );
}
