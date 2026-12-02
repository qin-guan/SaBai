import {
  saBaiAPIDomainOrderStatus,
  type SaBaiAPIDomainOrderStatusKey,
} from "@sabai/sdk/types";

export const ORDER_STATUSES = Object.values(saBaiAPIDomainOrderStatus);

export type OrderStatus = SaBaiAPIDomainOrderStatusKey;

/**
 * Statuses a PENDING order can be resolved to from the orders page.
 * DISPENSED is upstream's APPROVED; CANCELLED is upstream's reject and
 * releases the order's reserved stock.
 */
export const RESOLVED_ORDER_STATUSES = [
  "DISPENSED",
  "CANCELLED",
] as const satisfies readonly OrderStatus[];

export type ResolvedOrderStatus = (typeof RESOLVED_ORDER_STATUSES)[number];
