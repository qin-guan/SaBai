import type { SaBaiAPIEndpointsPharmacyOrdersGetResponse } from "@sabai/sdk/types";
import {
  allocationBrands,
  flattenPendingQueue,
  formatExpiry,
  type PendingOrder,
} from "~/classic/lib/utils/pendingOrders";

const order = (brands: string[]): PendingOrder => ({
  orderId: "o",
  medicationActiveIngredientId: "i",
  medicationName: "Paracetamol",
  unitOfMeasurement: "tablets",
  quantity: 10,
  isLowStock: false,
  dosageInstructions: "1 daily",
  allocations: brands.map((brandName, n) => ({
    stockId: `s${n}`,
    medicationBrandId: `b${n}`,
    brandName,
    location: "A1",
    expiry: "2027-12-31T00:00:00Z",
    quantity: 5,
  })),
});

describe("flattenPendingQueue", () => {
  it("returns one row per visit with orders and skips empty visits", () => {
    const patient = { displayId: "PC1", name: "A", villageCode: null };
    const groups: SaBaiAPIEndpointsPharmacyOrdersGetResponse[] = [
      {
        patient,
        visits: [
          {
            visitId: "v1",
            visitDate: "2026-01-01",
            orders: [order([])],
            diagnoses: [],
          },
          { visitId: "v2", visitDate: "2026-01-02", orders: [], diagnoses: [] },
        ],
      },
    ];
    const rows = flattenPendingQueue(groups);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.visit.visitId).toBe("v1");
    expect(rows[0]?.patient).toBe(patient);
  });
});

describe("allocationBrands", () => {
  it("deduplicates brands", () => {
    expect(allocationBrands(order(["X", "Y", "X"]))).toEqual(["X", "Y"]);
  });
});

describe("formatExpiry", () => {
  it("formats as dd/mm/yyyy", () => {
    expect(formatExpiry("2027-12-31T12:00:00Z")).toBe("31/12/2027");
  });
});
