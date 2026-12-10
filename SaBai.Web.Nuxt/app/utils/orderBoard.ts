import type { SaBaiAPIEndpointsPharmacyOrdersGetDiagnosisItem } from "@sabai/sdk/types";
import type { OrderAllocation, PharmacyQueue, PharmacyQueueOrder } from "./medicationCache";

/**
 * The pharmacy board: one card per patient visit in one lane, the visit's
 * medications as rows inside the card (the pharmacist packs one bag per
 * patient). Waiting holds visits with anything still to pack, Packed the
 * visits whose every order is packed, Dispensed the visits already handed out.
 */

export type OrderLane = "waiting" | "packed" | "dispensed";

export const ORDER_LANES: readonly { key: OrderLane; label: string; empty: string }[] = [
  { key: "waiting", label: "Waiting", empty: "Nothing is waiting to be packed." },
  { key: "packed", label: "Packed", empty: "No packed orders are waiting for the patient." },
  { key: "dispensed", label: "Dispensed", empty: "Nothing has been dispensed yet." },
];

/** One medication of a card. */
export interface BoardOrder {
  /** The order id. */
  id: string;
  medicationName: string;
  quantity: number;
  unit: string;
  dosageInstructions: string;
  remarks: string | null;
  allocations: readonly OrderAllocation[];
  isLowStock: boolean;
  createdAt: string;
  preparedAt: string | null;
  dispensedAt: string | null;
  /** The queue entry of a pending order (what its edits start from). Absent on dispensed orders. */
  item?: PharmacyQueueOrder;
}

/** A diagnosis of a visit, as the API has it (the board only reads it). */
export type BoardDiagnosis = Partial<SaBaiAPIEndpointsPharmacyOrdersGetDiagnosisItem>;

/** One patient visit in one lane. */
export interface BoardCard {
  /** `${lane}:${visitId}`, unique on the board. */
  id: string;
  lane: OrderLane;
  visitId: string;
  visitDate: string | null;
  patientName: string;
  /** The patient's record id, when known (the card links to the record). */
  patientId?: string | null;
  patientDisplayId: string | null;
  villageCode: string | null;
  diagnoses: readonly BoardDiagnosis[];
  orders: BoardOrder[];
  /** How many of `orders` are packed (preparedAt set). Equals orders.length on packed cards. */
  packedCount: number;
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

const oldestFirst = (a: BoardOrder, b: BoardOrder) => time(a.createdAt) - time(b.createdAt);

/** Pending orders of the (filtered) queue as cards, one per visit. */
export function queueCards(
  queue: readonly PharmacyQueue[],
  extras: {
    remarksOf?: (orderId: string) => string | null | undefined;
    patientIdOf?: (displayId: string) => string | null | undefined;
  } = {},
): BoardCard[] {
  return queue.flatMap((group) =>
    group.visits.flatMap((visit): BoardCard[] => {
      if (visit.orders.length === 0) return [];
      const rows = visit.orders.map(
        (item): BoardOrder => ({
          id: item.orderId,
          medicationName: item.medicationName,
          quantity: item.quantity,
          unit: item.unitOfMeasurement,
          dosageInstructions: item.dosageInstructions,
          remarks: extras.remarksOf?.(item.orderId) ?? null,
          allocations: item.allocations,
          isLowStock: item.isLowStock,
          createdAt: item.createdAt,
          preparedAt: item.preparedAt ?? null,
          dispensedAt: null,
          item,
        }),
      );
      const open = rows.filter((row) => !row.preparedAt).sort(oldestFirst);
      const packed = rows.filter((row) => row.preparedAt).sort(oldestFirst);
      const lane: OrderLane = open.length === 0 ? "packed" : "waiting";
      return [
        {
          id: `${lane}:${visit.visitId}`,
          lane,
          visitId: visit.visitId,
          visitDate: visit.visitDate ?? null,
          patientName: group.patient.name,
          patientId: extras.patientIdOf?.(group.patient.displayId) ?? null,
          patientDisplayId: group.patient.displayId,
          villageCode: group.patient.villageCode ?? null,
          diagnoses: visit.diagnoses ?? [],
          orders: [...open, ...packed],
          packedCount: packed.length,
        },
      ];
    }),
  );
}

/** A dispensed order as the page has it, before grouping. */
export interface DispensedOrderInput {
  visitId: string;
  visitDate?: string | null;
  patientName: string;
  patientId?: string | null;
  patientDisplayId: string | null;
  villageCode?: string | null;
  /** `dispensedAt` set, no `item`. */
  order: BoardOrder;
}

/** Dispensed orders as cards, one per visit, lane 'dispensed'. */
export function dispensedCards(orders: readonly DispensedOrderInput[]): BoardCard[] {
  const groups = new Map<string, DispensedOrderInput[]>();
  for (const input of orders) {
    const group = groups.get(input.visitId);
    if (group) group.push(input);
    else groups.set(input.visitId, [input]);
  }
  return [...groups.entries()].map(([visitId, group]) => {
    const first = group[0]!;
    const rows = group
      .map((input) => input.order)
      .sort((a, b) => time(b.dispensedAt) - time(a.dispensedAt));
    return {
      id: `dispensed:${visitId}`,
      lane: "dispensed",
      visitId,
      visitDate: first.visitDate ?? null,
      patientName: first.patientName,
      patientId: first.patientId ?? null,
      patientDisplayId: first.patientDisplayId,
      villageCode: first.villageCode ?? null,
      diagnoses: [],
      orders: rows,
      packedCount: rows.length,
    };
  });
}

/** The latest of a timestamp per order, falling back to `createdAt`. */
const latest = (card: BoardCard, pick: (order: BoardOrder) => string | null) =>
  Math.max(0, ...card.orders.map((order) => time(pick(order) ?? order.createdAt)));

/**
 * The cards of each lane, sorted: Waiting oldest first (by each card's oldest
 * order), Packed and Dispensed latest first (by when they were packed or
 * handed out).
 */
export function cardsByLane(cards: readonly BoardCard[]): Record<OrderLane, BoardCard[]> {
  const lanes: Record<OrderLane, BoardCard[]> = { waiting: [], packed: [], dispensed: [] };
  for (const card of cards) lanes[card.lane].push(card);
  const oldest = (card: BoardCard) =>
    card.orders.length ? Math.min(...card.orders.map((order) => time(order.createdAt))) : 0;
  lanes.waiting.sort((a, b) => oldest(a) - oldest(b));
  lanes.packed.sort((a, b) => latest(b, (o) => o.preparedAt) - latest(a, (o) => o.preparedAt));
  lanes.dispensed.sort((a, b) => latest(b, (o) => o.dispensedAt) - latest(a, (o) => o.dispensedAt));
  return lanes;
}

/** Number of medication orders across cards. */
export function countBoardOrders(cards: readonly BoardCard[]): number {
  return cards.reduce((sum, card) => sum + card.orders.length, 0);
}
