import { describe, expect, it } from "vitest";
import type { PharmacyQueue } from "~/utils/medicationCache";
import {
  cardsByLane,
  countBoardOrders,
  dispensedCards,
  queueCards,
  type BoardOrder,
  type DispensedOrderInput,
} from "~/utils/orderBoard";

const item = (orderId: string, createdAt: string, preparedAt: string | null = null) => ({
  orderId,
  medicationActiveIngredientId: "ing",
  medicationName: `Med ${orderId}`,
  unitOfMeasurement: "tablet",
  quantity: 10,
  isLowStock: false,
  dosageInstructions: "1 daily",
  allocations: [],
  createdAt,
  preparedAt,
});

type Item = ReturnType<typeof item>;
const visit = (visitId: string, orders: Item[]) => ({
  visitId,
  visitDate: "2026-11-22T00:00:00Z",
  diagnoses: [],
  orders,
});
const patient = (displayId: string, name: string, visits: ReturnType<typeof visit>[]): PharmacyQueue => ({
  patient: { displayId, name, villageCode: "KS" },
  visits,
});

const board = (queue: PharmacyQueue[]) => cardsByLane(queueCards(queue));

describe("queueCards", () => {
  it("makes one card per visit holding all its orders", () => {
    const cards = queueCards([
      patient("KS0001", "Sok Dara", [
        visit("v1", [item("a", "2026-11-20T00:00:00Z"), item("b", "2026-11-21T00:00:00Z")]),
      ]),
    ]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: "waiting:v1",
      lane: "waiting",
      visitId: "v1",
      patientName: "Sok Dara",
      patientDisplayId: "KS0001",
      villageCode: "KS",
      packedCount: 0,
    });
    expect(cards[0]!.orders.map((o) => o.id)).toEqual(["a", "b"]);
    expect(cards[0]!.orders[0]!.item?.orderId).toBe("a");
  });

  it("keeps a partly packed visit in Waiting with its packedCount", () => {
    const [card] = queueCards([
      patient("KS0001", "Sok Dara", [
        visit("v1", [item("a", "2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z"), item("b", "2026-11-21T00:00:00Z")]),
      ]),
    ]);
    expect(card).toMatchObject({ lane: "waiting", packedCount: 1 });
    expect(card!.orders).toHaveLength(2);
  });

  it("puts an all-packed visit in Packed", () => {
    const [card] = queueCards([
      patient("KS0001", "Sok Dara", [
        visit("v1", [
          item("a", "2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z"),
          item("b", "2026-11-21T00:00:00Z", "2026-11-21T01:00:00Z"),
        ]),
      ]),
    ]);
    expect(card).toMatchObject({ id: "packed:v1", lane: "packed", packedCount: 2 });
  });

  it("gives two visits of the same patient two cards and skips empty visits", () => {
    const cards = queueCards([
      patient("KS0001", "Sok Dara", [
        visit("v1", [item("a", "2026-11-20T00:00:00Z")]),
        visit("v2", [item("b", "2026-11-21T00:00:00Z")]),
        visit("v3", []),
      ]),
    ]);
    expect(cards.map((c) => c.id)).toEqual(["waiting:v1", "waiting:v2"]);
  });

  it("orders rows unpacked first, then packed, oldest first within each", () => {
    const [card] = queueCards([
      patient("KS0001", "Sok Dara", [
        visit("v1", [
          item("p-new", "2026-11-23T00:00:00Z", "2026-11-24T00:00:00Z"),
          item("u-new", "2026-11-22T00:00:00Z"),
          item("p-old", "2026-11-19T00:00:00Z", "2026-11-24T00:00:00Z"),
          item("u-old", "2026-11-20T00:00:00Z"),
        ]),
      ]),
    ]);
    expect(card!.orders.map((o) => o.id)).toEqual(["u-old", "u-new", "p-old", "p-new"]);
  });

  it("takes remarks from the extras", () => {
    const [card] = queueCards(
      [patient("KS0001", "Sok Dara", [visit("v1", [item("a", "2026-11-20T00:00:00Z")])])],
      { remarksOf: (id) => (id === "a" ? "after food" : null) },
    );
    expect(card!.orders[0]!.remarks).toBe("after food");
  });
});

const dispensed = (
  visitId: string,
  orderId: string,
  dispensedAt: string,
  name = "Sok Dara",
): DispensedOrderInput => {
  const order: BoardOrder = {
    id: orderId,
    medicationName: `Med ${orderId}`,
    quantity: 5,
    unit: "tablet",
    dosageInstructions: "1 daily",
    remarks: null,
    allocations: [],
    isLowStock: false,
    createdAt: "2026-11-01T00:00:00Z",
    preparedAt: "2026-11-02T00:00:00Z",
    dispensedAt,
  };
  return { visitId, visitDate: "2026-11-01T00:00:00Z", patientName: name, patientDisplayId: "KS0001", order };
};

describe("dispensedCards", () => {
  it("groups by visit, rows latest dispensed first", () => {
    const cards = dispensedCards([
      dispensed("v1", "a", "2026-11-10T00:00:00Z"),
      dispensed("v2", "c", "2026-11-12T00:00:00Z", "Chan Mony"),
      dispensed("v1", "b", "2026-11-11T00:00:00Z"),
    ]);
    expect(cards.map((c) => c.id)).toEqual(["dispensed:v1", "dispensed:v2"]);
    expect(cards[0]).toMatchObject({ lane: "dispensed", patientName: "Sok Dara", diagnoses: [], packedCount: 2 });
    expect(cards[0]!.orders.map((o) => o.id)).toEqual(["b", "a"]);
    expect(cards[1]!.villageCode).toBeNull();
  });
});

describe("cardsByLane", () => {
  it("sorts Waiting oldest first by each card's oldest order", () => {
    const lanes = board([
      patient("KS0001", "A", [visit("v-new", [item("n", "2026-11-25T00:00:00Z")])]),
      patient("KS0002", "B", [
        visit("v-old", [item("x", "2026-11-26T00:00:00Z"), item("y", "2026-11-18T00:00:00Z")]),
      ]),
      patient("KS0003", "C", [visit("v-mid", [item("m", "2026-11-20T00:00:00Z")])]),
    ]);
    expect(lanes.waiting.map((c) => c.visitId)).toEqual(["v-old", "v-mid", "v-new"]);
    expect(lanes.packed).toEqual([]);
    expect(lanes.dispensed).toEqual([]);
  });

  it("sorts Packed latest first by each card's latest preparedAt", () => {
    const lanes = board([
      patient("KS0001", "A", [visit("v1", [item("a", "2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z")])]),
      patient("KS0002", "B", [
        visit("v2", [
          item("b", "2026-11-10T00:00:00Z", "2026-11-22T00:00:00Z"),
          item("c", "2026-11-10T00:00:00Z", "2026-11-23T00:00:00Z"),
        ]),
      ]),
      patient("KS0003", "C", [visit("v3", [item("d", "2026-11-19T00:00:00Z", "2026-11-22T12:00:00Z")])]),
    ]);
    expect(lanes.packed.map((c) => c.visitId)).toEqual(["v2", "v3", "v1"]);
  });

  it("sorts Dispensed latest first by each card's latest dispensedAt", () => {
    const lanes = cardsByLane(
      dispensedCards([
        dispensed("v1", "a", "2026-11-10T00:00:00Z"),
        dispensed("v2", "b", "2026-11-12T00:00:00Z"),
        dispensed("v1", "c", "2026-11-11T00:00:00Z"),
        dispensed("v3", "d", "2026-11-09T00:00:00Z"),
      ]),
    );
    expect(lanes.dispensed.map((c) => c.visitId)).toEqual(["v2", "v1", "v3"]);
  });
});

describe("countBoardOrders", () => {
  it("counts medication orders across cards", () => {
    const cards = [
      ...queueCards([
        patient("KS0001", "A", [
          visit("v1", [item("a", "2026-11-20T00:00:00Z"), item("b", "2026-11-21T00:00:00Z")]),
          visit("v2", [item("c", "2026-11-22T00:00:00Z")]),
        ]),
      ]),
      ...dispensedCards([dispensed("v9", "z", "2026-11-10T00:00:00Z")]),
    ];
    expect(countBoardOrders(cards)).toBe(4);
    expect(countBoardOrders([])).toBe(0);
  });
});
