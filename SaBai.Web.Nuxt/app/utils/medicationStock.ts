import { z } from "zod";
import type { Option } from "./options";
import type {
  SaBaiAPIDomainStockStatusKey,
  SaBaiAPIEndpointsMedicationStockWithBrandGetResponse,
} from "@sabai/sdk/types";
import { saBaiAPIDomainStockStatus } from "@sabai/sdk/types";
import { formatQuantity } from "./quantity";

export const MAX_SPLITS = 10;
export const MIN_SPLITS = 2;

export type StockStatus = SaBaiAPIDomainStockStatusKey;
export type MedicationStockRow = SaBaiAPIEndpointsMedicationStockWithBrandGetResponse;

export const STOCK_STATUSES = Object.values(saBaiAPIDomainStockStatus) as StockStatus[];

/** "active" → "Active": statuses are shown capitalised, like every other badge. */
export function stockStatusLabel(status: string): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ") : "";
}

export const stockStatusOptions: Option[] = STOCK_STATUSES.map((status) => ({
  label: stockStatusLabel(status),
  value: status,
}));

export const splitSchema = z.object({
  quantity: z.number().int().positive(),
  location: z.string(),
  stockStatus: z.enum(STOCK_STATUSES as [StockStatus, ...StockStatus[]]),
  remarks: z.string().optional(),
});

export type SplitPayload = z.infer<typeof splitSchema>;

function splitKey(split: SplitPayload) {
  return JSON.stringify([split.location, split.stockStatus, split.quantity, split.remarks ?? ""]);
}

function areSplitsDistinct(splits: SplitPayload[]) {
  return new Set(splits.map(splitKey)).size == splits.length;
}

/**
 * Checks a split before it is sent. Only a batch's unreserved units can be
 * split off (units reserved for pending orders stay in it), so `parentQty` is
 * the batch's available quantity and `reservedQty` what stays behind. `unit`
 * (the ingredient's, "tablet") makes the quantities in the messages explicit.
 */
export function validateSplits(splits: SplitPayload[], parentQty: number, reservedQty = 0, unit?: string | null) {
  if (parentQty <= 0) {
    return {
      success: false,
      message: "All of this batch is reserved for pending orders, so you can't split it.",
    };
  }

  if (splits.length === 0) {
    return { success: false, message: "Add at least 2 new batches." };
  }

  if (splits.length === 1) {
    return {
      success: false,
      message: "A split needs at least 2 new batches. To change this batch, edit it instead.",
    };
  }

  if (splits.length > MAX_SPLITS) {
    return { success: false, message: `Split into ${MAX_SPLITS} batches at most.` };
  }

  const quantity = splits.reduce((accumulator, current) => accumulator + current.quantity, 0);

  if (quantity !== parentQty) {
    return {
      success: false,
      message:
        reservedQty > 0
          ? `The new batches must add up to the ${unit ? formatQuantity(parentQty, unit) : `${parentQty} units`} that are not reserved (now ${unit ? formatQuantity(quantity, unit) : quantity}). The other ${unit ? formatQuantity(reservedQty, unit) : reservedQty} ${reservedQty === 1 ? "is" : "are"} reserved for pending orders.`
          : unit
            ? `The new batches must add up to ${formatQuantity(parentQty, unit)} (now ${formatQuantity(quantity, unit)}).`
            : "The new batches must add up to the batch quantity.",
    };
  }

  if (!areSplitsDistinct(splits)) {
    return { success: false, message: "Two of the new batches are the same. Change one of them." };
  }

  return { success: true, message: "Splits are valid!" };
}
