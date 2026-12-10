import { describe, expect, it } from "vitest";
import type { PharmacyQueue } from "~/utils/medicationCache";
import { cardsByLane, queueCards } from "~/utils/orderBoard";

const item = (orderId: string, createdAt: string, preparedAt: string | null = null) => ({
  orderId,
  medicationActiveIngredientId: "ing",
  medicationName: "Paracetamol",
  unitOfMeasurement: "tablet",
  quantity: 10,
  isLowStock: false,
  dosageInstructions: "1 daily",
  allocations: [],
  createdAt,
  preparedAt,
});

const queue: PharmacyQueue[] = [
  {
    patient: { displayId: "KS0001", name: "Sok Dara", villageCode: "KS" },
    visits: [
      {
        visitId: "v1",
        visitDate: "2026-11-22T00:00:00Z",
        diagnoses: [],
        orders: [item("old", "2026-11-20T00:00:00Z"), item("packed", "2026-11-21T00:00:00Z", "2026-11-21T01:00:00Z"), item("new", "2026-11-23T00:00:00Z")],
      },
    ],
  },
];

describe("order board", () => {
  it("puts unpacked pending orders in Waiting and packed ones in Packed, latest first", () => {
    const lanes = cardsByLane(queueCards(queue));
    expect(lanes.waiting.map((c) => c.id)).toEqual(["new", "old"]);
    expect(lanes.packed.map((c) => c.id)).toEqual(["packed"]);
    expect(lanes.dispensed).toEqual([]);
    expect(lanes.waiting[0]).toMatchObject({ patientName: "Sok Dara", patientDisplayId: "KS0001", visitId: "v1" });
  });
});
