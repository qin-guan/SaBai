using SaBai.API.Domain;
using SaBai.API.Endpoints.Analytics.Daily.Get;
using SaBai.API.Endpoints.Analytics.Medications.Get;

namespace SaBai.Tests.Analytics;

public sealed class MedicationUsageTests
{
    private static readonly Guid Paracetamol = Guid.Parse("01900000-0000-7000-8000-000000000001");
    private static readonly Guid Ibuprofen = Guid.Parse("01900000-0000-7000-8000-000000000002");
    private static readonly Guid Unused = Guid.Parse("01900000-0000-7000-8000-000000000003");
    private static readonly Guid PatientA = Guid.Parse("01900000-0000-7000-8000-0000000000a1");
    private static readonly Guid PatientB = Guid.Parse("01900000-0000-7000-8000-0000000000b1");

    // 5 to 7 December in Cambodia (UTC+7).
    private static readonly DayBuckets Days = new(new(2026, 12, 5), new(2026, 12, 7), 420);

    private static readonly MedicationUsage.IngredientRow[] Ingredients =
    [
        new(Unused, "Albendazole", "tablet", FallBelow: 10, AvailableNow: 50),
        new(Ibuprofen, "Ibuprofen", "tablet", FallBelow: 100, AvailableNow: 100),
        new(Paracetamol, "Paracetamol", "tablet", FallBelow: 20, AvailableNow: 300),
    ];

    /// <summary>Noon local time on a December day.</summary>
    private static DateTimeOffset Noon(int day) => new(2026, 12, day, 5, 0, 0, TimeSpan.Zero);

    private static MedicationUsage.OrderRow Dispensed(
        Guid ingredient,
        int quantity,
        int placedDay,
        int dispensedDay,
        Guid patient
    ) => new(ingredient, OrderStatus.Dispensed, quantity, Noon(placedDay), Noon(dispensedDay), patient);

    [Test]
    public async Task Summarise_CountsUnitsOrdersPatientsAndDays_PerIngredient()
    {
        MedicationUsage.OrderRow[] orders =
        [
            Dispensed(Paracetamol, 10, placedDay: 5, dispensedDay: 5, PatientA),
            Dispensed(Paracetamol, 20, placedDay: 5, dispensedDay: 5, PatientA),
            Dispensed(Paracetamol, 30, placedDay: 7, dispensedDay: 7, PatientB),
            Dispensed(Ibuprofen, 6, placedDay: 6, dispensedDay: 6, PatientA),
        ];

        var usage = MedicationUsage.Summarise(Days, Ingredients, orders, []);

        var paracetamol = usage.Single(x => x.IngredientId == Paracetamol);
        await Assert.That(paracetamol.OrdersPlaced).IsEqualTo(3);
        await Assert.That(paracetamol.OrdersDispensed).IsEqualTo(3);
        await Assert.That(paracetamol.UnitsDispensed).IsEqualTo(60);
        await Assert.That(paracetamol.PatientsDispensedTo).IsEqualTo(2);
        await Assert.That(paracetamol.DaysDispensed).IsEqualTo(2);
        await Assert.That(paracetamol.UnitsDispensedByDay).IsEquivalentTo([30, 0, 30]);
    }

    [Test]
    public async Task Summarise_PutsTheMostDispensedFirst_AndKeepsUnusedIngredients()
    {
        MedicationUsage.OrderRow[] orders =
        [
            Dispensed(Paracetamol, 10, placedDay: 5, dispensedDay: 5, PatientA),
            Dispensed(Paracetamol, 10, placedDay: 6, dispensedDay: 6, PatientB),
            Dispensed(Ibuprofen, 500, placedDay: 6, dispensedDay: 6, PatientA),
        ];

        var usage = MedicationUsage.Summarise(Days, Ingredients, orders, []);

        await Assert
            .That(usage.Select(x => x.Name))
            .IsEquivalentTo(["Paracetamol", "Ibuprofen", "Albendazole"]);
        await Assert.That(usage[0].Name).IsEqualTo("Paracetamol");
        await Assert.That(usage[2].Name).IsEqualTo("Albendazole");
        await Assert.That(usage[2].OrdersPlaced).IsEqualTo(0);
        await Assert.That(usage[2].UnitsDispensed).IsEqualTo(0);
    }

    [Test]
    public async Task Summarise_CountsAnOrderWhereItWasPlaced_AndWhereItWasDispensed()
    {
        MedicationUsage.OrderRow[] orders =
        [
            // Placed before the range, handed out in it: dispensed but not placed.
            Dispensed(Paracetamol, 10, placedDay: 3, dispensedDay: 5, PatientA),
            // Placed in the range, handed out after it: placed but not dispensed.
            Dispensed(Paracetamol, 20, placedDay: 7, dispensedDay: 9, PatientB),
            new(Paracetamol, OrderStatus.Pending, 5, Noon(6), null, PatientB),
            new(Paracetamol, OrderStatus.Cancelled, 7, Noon(6), null, PatientB),
        ];

        var paracetamol = MedicationUsage
            .Summarise(Days, Ingredients, orders, [])
            .Single(x => x.IngredientId == Paracetamol);

        await Assert.That(paracetamol.OrdersPlaced).IsEqualTo(3);
        await Assert.That(paracetamol.OrdersCancelled).IsEqualTo(1);
        await Assert.That(paracetamol.OrdersDispensed).IsEqualTo(1);
        await Assert.That(paracetamol.UnitsDispensed).IsEqualTo(10);
        await Assert.That(paracetamol.PatientsDispensedTo).IsEqualTo(1);
    }

    [Test]
    public async Task Summarise_UsesTheLocalDay()
    {
        // 16:59 UTC on the 4th is still the 4th in Cambodia; a minute later it is the 5th.
        var justBefore = new DateTimeOffset(2026, 12, 4, 16, 59, 0, TimeSpan.Zero);
        var justInside = new DateTimeOffset(2026, 12, 4, 17, 0, 0, TimeSpan.Zero);
        MedicationUsage.OrderRow[] orders =
        [
            new(Paracetamol, OrderStatus.Dispensed, 4, justBefore, justBefore, PatientA),
            new(Paracetamol, OrderStatus.Dispensed, 9, justInside, justInside, PatientB),
        ];

        var paracetamol = MedicationUsage
            .Summarise(Days, Ingredients, orders, [])
            .Single(x => x.IngredientId == Paracetamol);

        await Assert.That(paracetamol.UnitsDispensedByDay).IsEquivalentTo([9, 0, 0]);
        await Assert.That(paracetamol.OrdersPlaced).IsEqualTo(1);
    }

    [Test]
    public async Task Summarise_SplitsUnitsByBrand_MostFirst()
    {
        MedicationUsage.OrderRow[] orders =
        [
            Dispensed(Paracetamol, 30, placedDay: 5, dispensedDay: 5, PatientA),
        ];
        MedicationUsage.AllocationRow[] allocations =
        [
            new(Paracetamol, "Generic", 4, Noon(5)),
            new(Paracetamol, "Panadol", 20, Noon(5)),
            new(Paracetamol, "Panadol", 6, Noon(5)),
            // Handed out after the range.
            new(Paracetamol, "Tylenol", 99, Noon(9)),
            new(Ibuprofen, "Nurofen", 3, Noon(6)),
        ];

        var paracetamol = MedicationUsage
            .Summarise(Days, Ingredients, orders, allocations)
            .Single(x => x.IngredientId == Paracetamol);

        await Assert.That(paracetamol.Brands.Count).IsEqualTo(2);
        await Assert.That(paracetamol.Brands[0]).IsEqualTo(new BrandUsage("Panadol", 26));
        await Assert.That(paracetamol.Brands[1]).IsEqualTo(new BrandUsage("Generic", 4));
    }

    [Test]
    public async Task Summarise_FlagsLowStock_AtOrBelowTheLevel()
    {
        var usage = MedicationUsage.Summarise(Days, Ingredients, [], []);

        await Assert.That(usage.Single(x => x.IngredientId == Ibuprofen).IsLowStock).IsTrue();
        await Assert.That(usage.Single(x => x.IngredientId == Paracetamol).IsLowStock).IsFalse();
        await Assert.That(usage.Single(x => x.IngredientId == Paracetamol).AvailableNow).IsEqualTo(300);
    }
}
