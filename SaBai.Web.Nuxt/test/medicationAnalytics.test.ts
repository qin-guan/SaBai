import {
  clinicDaysOfStockLeft,
  formatAverage,
  hasUsage,
  medicationUsageCsv,
  rankIngredientUsage,
  unitsPerDispensingDay,
  usageTotals,
  type IngredientUsage,
} from "~/utils/medicationAnalytics";

const usage = (name: string, over: Partial<IngredientUsage> = {}): IngredientUsage => ({
  ingredientId: name,
  name,
  unitOfMeasurement: "tablet",
  ordersPlaced: 0,
  ordersCancelled: 0,
  ordersDispensed: 0,
  unitsDispensed: 0,
  patientsDispensedTo: 0,
  daysDispensed: 0,
  unitsDispensedByDay: [],
  brands: [],
  availableNow: 0,
  fallBelow: 0,
  isLowStock: false,
  ...over,
});

describe("rankIngredientUsage", () => {
  const items = [
    usage("Ibuprofen", { unitsDispensed: 20, ordersDispensed: 4, patientsDispensedTo: 4 }),
    usage("Paracetamol", { unitsDispensed: 90, ordersDispensed: 3, patientsDispensedTo: 3 }),
    usage("Amoxicillin", { unitsDispensed: 20, ordersDispensed: 1, patientsDispensedTo: 1 }),
  ];

  it("puts the highest first, by the chosen measure", () => {
    expect(rankIngredientUsage(items, "unitsDispensed").map((i) => i.name)).toEqual(["Paracetamol", "Amoxicillin", "Ibuprofen"]);
    expect(rankIngredientUsage(items, "ordersDispensed").map((i) => i.name)).toEqual(["Ibuprofen", "Paracetamol", "Amoxicillin"]);
  });

  it("breaks ties by units dispensed, then by name", () => {
    const tied = [usage("b", { ordersPlaced: 2 }), usage("a", { ordersPlaced: 2 }), usage("c", { ordersPlaced: 2, unitsDispensed: 5 })];
    expect(rankIngredientUsage(tied, "ordersPlaced").map((i) => i.name)).toEqual(["c", "a", "b"]);
  });

  it("leaves the list it was given as it was", () => {
    rankIngredientUsage(items, "unitsDispensed");
    expect(items[0]!.name).toBe("Ibuprofen");
  });
});

describe("hasUsage", () => {
  it("is true once something was ordered or handed out", () => {
    expect(hasUsage(usage("x"))).toBe(false);
    expect(hasUsage(usage("x", { ordersPlaced: 1 }))).toBe(true);
    // Placed before the range, dispensed in it.
    expect(hasUsage(usage("x", { ordersDispensed: 1 }))).toBe(true);
  });
});

describe("unitsPerDispensingDay and clinicDaysOfStockLeft", () => {
  it("averages over the days it was dispensed, not every day of the range", () => {
    const item = usage("x", { unitsDispensed: 90, daysDispensed: 3, availableNow: 100 });
    expect(unitsPerDispensingDay(item)).toBe(30);
    expect(clinicDaysOfStockLeft(item)).toBe(3);
  });

  it("is null when none was dispensed", () => {
    const item = usage("x", { availableNow: 100 });
    expect(unitsPerDispensingDay(item)).toBeNull();
    expect(clinicDaysOfStockLeft(item)).toBeNull();
  });

  it("is zero days when there is less than one day's worth, or nothing", () => {
    expect(clinicDaysOfStockLeft(usage("x", { unitsDispensed: 30, daysDispensed: 1, availableNow: 29 }))).toBe(0);
    expect(clinicDaysOfStockLeft(usage("x", { unitsDispensed: 30, daysDispensed: 1, availableNow: 0 }))).toBe(0);
  });
});

describe("formatAverage", () => {
  it("shows whole numbers plainly and others to one decimal place", () => {
    expect(formatAverage(30)).toBe("30");
    expect(formatAverage(10 / 3)).toBe("3.3");
    expect(formatAverage(2.96)).toBe("3");
  });
});

describe("usageTotals", () => {
  it("adds the orders up and counts the ingredients that were dispensed", () => {
    const totals = usageTotals([
      usage("a", { ordersPlaced: 3, ordersCancelled: 1, ordersDispensed: 2 }),
      usage("b", { ordersPlaced: 1 }),
    ]);
    expect(totals).toEqual({ ingredientsDispensed: 1, ordersPlaced: 4, ordersCancelled: 1, ordersDispensed: 2 });
  });
});

describe("medicationUsageCsv", () => {
  it("writes a header and one row per ingredient", () => {
    const csv = medicationUsageCsv([
      usage("Paracetamol", {
        unitsDispensed: 31,
        ordersDispensed: 2,
        patientsDispensedTo: 2,
        daysDispensed: 1,
        ordersPlaced: 4,
        availableNow: 98,
        fallBelow: 200,
        isLowStock: true,
        brands: [{ brandName: "Panadol, 500 mg", unitsDispensed: 27 }, { brandName: "Generic", unitsDispensed: 4 }],
      }),
    ]);
    const [header, row] = csv.split("\r\n");
    expect(header!.startsWith("Active ingredient,Unit,Units dispensed,Orders dispensed,Patients")).toBe(true);
    expect(row).toBe('Paracetamol,tablet,31,2,2,1,31,4,0,98,200,yes,3,"Panadol, 500 mg: 27; Generic: 4"');
  });

  it("leaves the averages empty when none was dispensed", () => {
    const row = medicationUsageCsv([usage("Unused", { availableNow: 5 })]).split("\r\n")[1];
    expect(row).toBe("Unused,tablet,0,0,0,0,,0,0,5,0,no,,");
  });

  it("stops a spreadsheet from running a name as a formula", () => {
    const row = medicationUsageCsv([usage("=HYPERLINK(1)")]).split("\r\n")[1];
    expect(row!.startsWith("'=HYPERLINK(1),")).toBe(true);
  });
});
