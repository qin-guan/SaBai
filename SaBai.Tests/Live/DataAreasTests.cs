using Microsoft.EntityFrameworkCore;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Live;

namespace SaBai.Tests.Live;

public sealed class DataAreasTests
{
    [Test]
    public async Task EveryEntity_HasAnArea_OrIsDeliberatelySilent()
    {
        // The model is built without connecting to a database.
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=unused;Database=unused")
            .Options;
        await using var db = new AppDbContext(options);

        var undecided = db
            .Model.GetEntityTypes()
            // Join rows and other keyless/shared types are announced through the entities they hang off.
            .Where(x => !x.HasSharedClrType && !x.IsOwned())
            .Select(x => x.ClrType)
            .Where(x => !DataAreas.Covers(x) && !DataAreas.IsSilent(x))
            .Select(x => x.FullName)
            .ToList();

        await Assert.That(undecided).IsEmpty();
    }

    [Test]
    public async Task Of_GroupsRelatedEntities_AndIsNullForSilentOnes()
    {
        await Assert.That(DataAreas.Of(typeof(Order))).IsEqualTo(DataAreas.Orders);
        await Assert.That(DataAreas.Of(typeof(OrderAllocation))).IsEqualTo(DataAreas.Orders);
        await Assert.That(DataAreas.Of(typeof(MedicationStock))).IsEqualTo(DataAreas.Medication);
        await Assert.That(DataAreas.Of(typeof(Diagnosis))).IsEqualTo(DataAreas.Consults);
        await Assert.That(DataAreas.Of(typeof(AuditLogEntry))).IsNull();
        await Assert.That(DataAreas.Of(typeof(Broadcast))).IsNull();
    }
}
