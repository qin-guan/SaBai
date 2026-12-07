using SaBai.API.Domain;
using SaBai.API.Sync;

namespace SaBai.Tests.Sync;

/// <summary>The pure parts of the write-back to the legacy database: key mapping and labels.</summary>
public sealed class UpstreamSyncTests
{
    [Test]
    [Arguments("patients", 1)]
    [Arguments("visits", 820001)]
    [Arguments("village_codes", 2_000_000)]
    public async Task ImportedId_TurnsBackIntoTheUpstreamId(string table, int upstreamId)
    {
        var local = DeterministicIds.For(table, upstreamId);

        await Assert.That(DeterministicIds.TryUpstreamId(table, local, out var back)).IsTrue();
        await Assert.That(back).IsEqualTo(upstreamId);
    }

    [Test]
    public async Task RowCreatedHere_HasNoUpstreamId()
    {
        // Real UUIDv7 ids carry the current time, far from the 2020 epoch imported ids count from.
        await Assert.That(DeterministicIds.TryUpstreamId("patients", Guid.CreateVersion7(), out _)).IsFalse();
        await Assert.That(DeterministicIds.TryUpstreamId("patients", Guid.NewGuid(), out _)).IsFalse();
    }

    [Test]
    public async Task IdFromAnotherTable_IsNotTakenForThisOne()
    {
        var visit = DeterministicIds.Visit(12);

        await Assert.That(DeterministicIds.TryUpstreamId("patients", visit, out _)).IsFalse();
    }

    [Test]
    public async Task EveryTable_HasUniqueTableAndEntityName()
    {
        await Assert.That(UpstreamTables.ByEntityType.Count).IsEqualTo(UpstreamTables.ByTable.Count);
        await Assert.That(UpstreamTables.ByEntityType.Keys).Contains(nameof(Patient));
        await Assert.That(UpstreamTables.ByEntityType.Keys).Contains(nameof(DentalConsult));
        // Staff accounts, stock history and attachments/allocations are not entities of their own upstream.
        await Assert.That(UpstreamTables.ByEntityType.Keys).DoesNotContain(nameof(StaffUser));
        await Assert.That(UpstreamTables.ByEntityType.Keys).DoesNotContain(nameof(StockChange));
        await Assert.That(UpstreamTables.ByEntityType.Keys).DoesNotContain(nameof(OrderAllocation));
    }

    [Test]
    public async Task Labels_UseTheNamesUpstreamStores()
    {
        await Assert.That(UpstreamTables.Label(Gender.Female)).IsEqualTo("female");
        await Assert.That(UpstreamTables.Label(OrderStatus.Pending)).IsEqualTo("PENDING");
        await Assert.That(UpstreamTables.Label(StockStatus.Donated)).IsEqualTo("donated");
        await Assert.That(UpstreamTables.Label(DiagnosisCategory.EarNoseThroat)).IsEqualTo("Ear Nose Throat");
        await Assert.That(UpstreamTables.Label(DiagnosisCategory.Cardiovascular)).IsEqualTo("Cardiovascular");
        await Assert.That(UpstreamTables.Label(ReferralServiceClass.ChronicManagement)).IsEqualTo("ChronicManagement");
    }

    [Test]
    [Arguments(ReferralState.New, "New")]
    [Arguments(ReferralState.None, "New")]
    [Arguments(ReferralState.Seen, "Seen")]
    [Arguments(ReferralState.Outgoing, "Seen")]
    [Arguments(ReferralState.Completed, "Completed")]
    [Arguments(ReferralState.CompletedSuccess, "Completed")]
    [Arguments(ReferralState.CompletedFailure, "Completed")]
    public async Task ReferralStates_FoldIntoWhatUpstreamHas(ReferralState state, string expected)
    {
        await Assert.That(UpstreamTables.ReferralStateLabel(state)).IsEqualTo(expected);
    }

    [Test]
    public async Task Text_IsCutToUpstreamsVarchar255()
    {
        await Assert.That(UpstreamTables.Trunc(new string('x', 300))!.Length).IsEqualTo(255);
        await Assert.That(UpstreamTables.Trunc("short")).IsEqualTo("short");
        await Assert.That(UpstreamTables.Trunc(null)).IsNull();
    }

    [Test]
    public async Task Timestamps_AreUtcForBothColumnKinds()
    {
        var local = new DateTimeOffset(2026, 3, 4, 10, 0, 0, TimeSpan.FromHours(7));

        await Assert.That(UpstreamTables.Tz(local)).IsEqualTo(new DateTimeOffset(2026, 3, 4, 3, 0, 0, TimeSpan.Zero));
        await Assert.That(UpstreamTables.Tz(local).Offset).IsEqualTo(TimeSpan.Zero);
        var naive = UpstreamTables.Ts(local);
        await Assert.That(naive).IsEqualTo(new DateTime(2026, 3, 4, 3, 0, 0));
        await Assert.That(naive.Kind).IsEqualTo(DateTimeKind.Unspecified);
    }

    [Test]
    public async Task Options_AreInactiveWithoutAConnectionString()
    {
        await Assert.That(new UpstreamSyncOptions { Enabled = true }.IsActive).IsFalse();
        await Assert.That(new UpstreamSyncOptions { ConnectionString = "Host=x" }.IsActive).IsFalse();
        await Assert.That(new UpstreamSyncOptions { Enabled = true, ConnectionString = "Host=x" }.IsActive).IsTrue();
    }
}
