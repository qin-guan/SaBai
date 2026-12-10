import { describe, expect, it } from "vitest";
import type { PharmacyQueue } from "~/utils/medicationCache";
import { countPharmacyQueue, filterPharmacyQueue, sortOrdersForPharmacy, sortPharmacyQueue } from "~/utils/orderQueue";

const order = (orderId: string, medicationName: string, extra: Partial<PharmacyQueue["visits"][number]["orders"][number]> = {}) => ({
  orderId,
  medicationActiveIngredientId: `ing-${orderId}`,
  medicationName,
  unitOfMeasurement: "tablet",
  quantity: 10,
  isLowStock: false,
  dosageInstructions: "1 tablet daily",
  allocations: [],
  createdAt: "2026-11-22T08:00:00Z",
  preparedAt: null,
  ...extra,
});

const queue: PharmacyQueue[] = [
  {
    patient: { displayId: "KS0001", name: "Sok Dara", villageCode: "KS" },
    visits: [
      {
        visitId: "v1",
        visitDate: "2026-11-22T08:00:00Z",
        diagnoses: [{ category: "Cardiovascular", details: "Hypertension" }],
        orders: [
          order("o1", "Amlodipine 5mg"),
          order("o2", "Paracetamol 500mg", {
            allocations: [{ stockId: "s1", medicationBrandId: "b1", brandName: "Panadol", location: "Shelf A1", expiry: "2027-01-06T00:00:00Z", quantity: 10 }],
          }),
        ],
      },
      { visitId: "v0", visitDate: "2026-11-01T08:00:00Z", diagnoses: [], orders: [order("o0", "Metformin 500mg")] },
    ],
  },
  {
    patient: { displayId: "PC0007", name: "Chan Sreymom", villageCode: "PC" },
    visits: [
      {
        visitId: "v2",
        visitDate: "2026-11-22T09:00:00Z",
        diagnoses: [],
        orders: [order("o3", "Cetirizine 10mg", { isLowStock: true, dosageInstructions: "1 tablet at night" })],
      },
    ],
  },
];

const ids = (result: PharmacyQueue[]) => result.flatMap((g) => g.visits.flatMap((v) => v.orders.map((o) => o.orderId)));

describe("filterPharmacyQueue", () => {
  it("returns the whole queue without a filter", () => {
    expect(ids(filterPharmacyQueue(queue, {}))).toEqual(["o1", "o2", "o0", "o3"]);
    expect(countPharmacyQueue(queue)).toEqual({ patients: 2, orders: 4 });
  });

  it("a patient or diagnosis match keeps the visit's orders; otherwise orders match one by one", () => {
    expect(ids(filterPharmacyQueue(queue, { query: "sok" }))).toEqual(["o1", "o2", "o0"]);
    expect(ids(filterPharmacyQueue(queue, { query: "ks0001" }))).toEqual(["o1", "o2", "o0"]);
    expect(ids(filterPharmacyQueue(queue, { query: "hypertension" }))).toEqual(["o1", "o2"]);
    expect(ids(filterPharmacyQueue(queue, { query: "paracetamol" }))).toEqual(["o2"]);
    expect(ids(filterPharmacyQueue(queue, { query: "panadol" }))).toEqual(["o2"]);
    expect(ids(filterPharmacyQueue(queue, { query: "at night" }))).toEqual(["o3"]);
    expect(ids(filterPharmacyQueue(queue, { query: "with food" }, { remarksOf: (id) => (id === "o0" ? "Take with food" : null) }))).toEqual(["o0"]);
  });

  it("filters by village and low stock, dropping emptied visits and patients", () => {
    expect(filterPharmacyQueue(queue, { villageCode: "PC" }).map((g) => g.patient.name)).toEqual(["Chan Sreymom"]);
    const low = filterPharmacyQueue(queue, { lowStockOnly: true });
    expect(low).toHaveLength(1);
    expect(ids(low)).toEqual(["o3"]);
  });

  it("follows a deep link to a visit or a patient", () => {
    expect(ids(filterPharmacyQueue(queue, { visitId: "v0" }))).toEqual(["o0"]);
    expect(ids(filterPharmacyQueue(queue, { patient: "PC0007" }))).toEqual(["o3"]);
    expect(ids(filterPharmacyQueue(queue, { patient: "patient-uuid" }, { patientIdOf: (d) => (d === "KS0001" ? "patient-uuid" : null) }))).toEqual(["o1", "o2", "o0"]);
    expect(filterPharmacyQueue(queue, { patient: "nobody" })).toEqual([]);
  });
});

describe("sorting for the pharmacist", () => {
  it("lists orders to prepare first, the latest on top, then prepared ones latest first, then history", () => {
    const rows = [
      { id: "prepared-new", status: "PENDING", createdAt: "2026-11-25T00:00:00Z", preparedAt: "2026-11-25T01:00:00Z" },
      { id: "dispensed", status: "DISPENSED", createdAt: "2026-11-26T00:00:00Z", preparedAt: null },
      { id: "waiting-old", status: "PENDING", createdAt: "2026-11-20T00:00:00Z", preparedAt: null },
      { id: "waiting-new", status: "PENDING", createdAt: "2026-11-24T00:00:00Z", preparedAt: null },
      { id: "prepared-old", status: "PENDING", createdAt: "2026-11-21T00:00:00Z", preparedAt: "2026-11-21T01:00:00Z" },
    ];
    expect(sortOrdersForPharmacy(rows).map((r) => r.id)).toEqual([
      "waiting-new",
      "waiting-old",
      "dispensed",
      "prepared-new",
      "prepared-old",
    ]);
  });

  it("puts the patient and visit with the newest unprepared order first, fully prepared ones last", () => {
    const q: PharmacyQueue[] = [
      {
        patient: { displayId: "A", name: "All prepared", villageCode: null },
        visits: [{ visitId: "va", visitDate: "2026-11-30T00:00:00Z", diagnoses: [], orders: [order("a1", "X", { createdAt: "2026-11-30T00:00:00Z", preparedAt: "2026-11-30T01:00:00Z" })] }],
      },
      {
        patient: { displayId: "B", name: "Older waiting", villageCode: null },
        visits: [{ visitId: "vb", visitDate: "2026-11-10T00:00:00Z", diagnoses: [], orders: [order("b1", "X", { createdAt: "2026-11-10T00:00:00Z" })] }],
      },
      {
        patient: { displayId: "C", name: "Newer waiting", villageCode: null },
        visits: [
          { visitId: "vc1", visitDate: "2026-11-12T00:00:00Z", diagnoses: [], orders: [order("c1", "X", { createdAt: "2026-11-12T00:00:00Z" })] },
          {
            visitId: "vc2",
            visitDate: "2026-11-15T00:00:00Z",
            diagnoses: [],
            orders: [
              order("c2", "X", { createdAt: "2026-11-15T00:00:00Z", preparedAt: "2026-11-15T01:00:00Z" }),
              order("c3", "X", { createdAt: "2026-11-14T00:00:00Z" }),
            ],
          },
        ],
      },
    ];
    const sorted = sortPharmacyQueue(q);
    expect(sorted.map((g) => g.patient.displayId)).toEqual(["C", "B", "A"]);
    // c1 (11-12) is older than c3 (11-14), the newest unprepared order, so visit vc2 leads.
    expect(sorted[0]!.visits.map((v) => v.visitId)).toEqual(["vc2", "vc1"]);
    expect(sorted[0]!.visits[0]!.orders.map((o) => o.orderId)).toEqual(["c3", "c2"]);
  });
});
