import type {
  MedicationStockWithBrandAndActiveIngredient,
  SplitPayload,
} from "~/classic/types/medication-stock";
import { MAX_SPLITS } from "~/classic/lib/constants/medicationStock";

function splitKey(split: SplitPayload) {
  return JSON.stringify([
    split.location,
    split.stockStatus,
    split.quantity,
    split.remarks ?? "",
  ]);
}

function areSplitsDistinct(splits: SplitPayload[]) {
  return new Set(splits.map(splitKey)).size == splits.length;
}

/**
 * Checks a split before it is sent. Only a batch's unreserved units can be
 * split off (units reserved for pending orders stay in it), so `parentQty` is
 * the batch's available quantity and `reservedQty` what stays behind.
 */
export function validateSplits(
  splits: SplitPayload[],
  parentQty: number,
  reservedQty = 0,
) {
  if (parentQty <= 0) {
    return {
      success: false,
      message:
        "All of this stock is reserved for pending orders, so none of it can be split off.",
    };
  }

  if (splits.length === 0) {
    return {
      success: false,
      message: "Submitting without a split does nothing!",
    };
  }

  if (splits.length === 1) {
    return {
      success: false,
      message:
        "Please use the editing function instead to edit a single split!",
    };
  }

  if (splits.length > MAX_SPLITS) {
    return {
      success: false,
      message: `Please do not exceed ${MAX_SPLITS} splits!`,
    };
  }

  const quantity = splits.reduce(
    (accumulator, current) => accumulator + current.quantity,
    0,
  );

  if (quantity !== parentQty) {
    return {
      success: false,
      message:
        reservedQty > 0
          ? `Child stock quantity must equal the ${parentQty} unreserved units; ${reservedQty} are reserved for pending orders.`
          : "Child stock quantity does not equal parent stock quantity!",
    };
  }

  if (!areSplitsDistinct(splits)) {
    return {
      success: false,
      message: "Splits are not distinct!",
    };
  }

  return {
    success: true,
    message: "Splits are valid!",
  };
}

/**
 * Client-side stock search: keeps a batch when the trimmed text is a
 * case-insensitive substring of its ingredient, brand, location or remarks.
 * Blank search keeps everything.
 */
export function filterStock(
  stock: MedicationStockWithBrandAndActiveIngredient[],
  searchText: string,
): MedicationStockWithBrandAndActiveIngredient[] {
  const needle = searchText.trim().toLowerCase();
  if (!needle) return stock;
  return stock.filter((item) =>
    [item.ingredientName, item.brandName, item.location, item.remarks].some(
      (field) => field?.toLowerCase().includes(needle),
    ),
  );
}

/** Formats a stock row only; saved names and remarks remain unchanged. */
export function stockMedicineDisplay(name: string, remarks: string | null) {
  const strengthPattern =
    /(?<![\w./+-])\d+(?:\.\d+)?\s*(?:mcg|[µμ]g|mg|g)(?:\s*\/\s*(?:\d+(?:\.\d+)?\s*)?(?:ml|l|g))?\b(?!\s*\/)/gi;
  const strengths = remarks?.match(strengthPattern) ?? [];
  const existing = name.match(strengthPattern) ?? [];
  const strength = strengths[0];
  // Leave multiple or conflicting strengths intact rather than guess which applies.
  if (
    !strength ||
    strengths.length !== 1 ||
    existing.length > 1 ||
    (existing.length &&
      existing[0]?.replace(/\s/g, "").toLowerCase() !==
        strength.replace(/\s/g, "").toLowerCase())
  ) {
    return { name, remarks: remarks ?? "" };
  }
  return {
    name: existing.length ? name : `${name} (${strength})`,
    remarks: (remarks ?? "")
      .replace(strength, "")
      .replace(/\(\s*\)/g, "")
      .replace(/^[\s,;:-]+|[\s,;:-]+$/g, "")
      .trim(),
  };
}
