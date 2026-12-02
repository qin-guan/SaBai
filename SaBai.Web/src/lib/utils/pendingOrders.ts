import type {
  SaBaiAPIEndpointsPharmacyOrdersGetPharmacyOrderItem,
  SaBaiAPIEndpointsPharmacyOrdersGetResponse,
} from "@sabai/sdk/types";

export type PendingOrder = SaBaiAPIEndpointsPharmacyOrdersGetPharmacyOrderItem;

/** One pending-orders row: a visit of a patient, with its orders and diagnoses. */
export type PendingVisitRow = {
  patient: SaBaiAPIEndpointsPharmacyOrdersGetResponse["patient"];
  visit: SaBaiAPIEndpointsPharmacyOrdersGetResponse["visits"][number];
};

/**
 * Flattens the API's patient -> visits grouping into one row per visit that
 * still has pending orders, newest visit first within each patient.
 */
export function flattenPendingQueue(
  groups: readonly SaBaiAPIEndpointsPharmacyOrdersGetResponse[],
): PendingVisitRow[] {
  return groups.flatMap((group) =>
    group.visits
      .filter((visit) => visit.orders.length > 0)
      .map((visit) => ({ patient: group.patient, visit })),
  );
}

/** e.g. "31/12/2027". */
export function formatExpiry(expiry: Date | string): string {
  return new Date(expiry).toLocaleDateString("en-GB");
}

/** The distinct brands an order draws on, in allocation order. */
export function allocationBrands(order: PendingOrder): string[] {
  return [...new Set(order.allocations.map((a) => a.brandName))];
}
