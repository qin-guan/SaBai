import type { OrderAllocation, PharmacyQueue, PharmacyQueueOrder } from "./medicationCache";

/**
 * The pharmacy board: every order as a card in one lane. Waiting and Packed
 * are the pending orders (packed once a pharmacist has marked them), Dispensed
 * the orders already handed out.
 */

export type OrderLane = "waiting" | "packed" | "dispensed";

export const ORDER_LANES: readonly { key: OrderLane; label: string; empty: string }[] = [
  { key: "waiting", label: "Waiting", empty: "Nothing is waiting to be packed." },
  { key: "packed", label: "Packed", empty: "No packed orders are waiting for the patient." },
  { key: "dispensed", label: "Dispensed", empty: "Nothing has been dispensed yet." },
];

export interface BoardCard {
  id: string;
  lane: OrderLane;
  patientName: string;
  patientDisplayId: string | null;
  villageCode: string | null;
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
  visitId?: string;
  /** The queue entry of a pending order (what its edits start from). */
  item?: PharmacyQueueOrder;
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Pending orders of the (filtered) queue as cards: Waiting until packed, then Packed. */
export function queueCards(
  queue: readonly PharmacyQueue[],
  extras: { remarksOf?: (orderId: string) => string | null | undefined } = {},
): BoardCard[] {
  return queue.flatMap((group) =>
    group.visits.flatMap((visit) =>
      visit.orders.map(
        (item): BoardCard => ({
          id: item.orderId,
          lane: item.preparedAt ? "packed" : "waiting",
          patientName: group.patient.name,
          patientDisplayId: group.patient.displayId,
          villageCode: group.patient.villageCode ?? null,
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
          visitId: visit.visitId,
          item,
        }),
      ),
    ),
  );
}

/** The cards of each lane, latest first (Dispensed by when it was handed out). */
export function cardsByLane(cards: readonly BoardCard[]): Record<OrderLane, BoardCard[]> {
  const lanes: Record<OrderLane, BoardCard[]> = { waiting: [], packed: [], dispensed: [] };
  for (const card of cards) lanes[card.lane].push(card);
  lanes.waiting.sort((a, b) => time(b.createdAt) - time(a.createdAt));
  lanes.packed.sort((a, b) => time(b.createdAt) - time(a.createdAt));
  lanes.dispensed.sort(
    (a, b) => time(b.dispensedAt ?? b.createdAt) - time(a.dispensedAt ?? a.createdAt),
  );
  return lanes;
}
