import type { SaBaiAPIEndpointsAnalyticsMedicationsGetIngredientUsage } from "@sabai/sdk/types";
import { csvCell } from "./analytics";

/** How one active ingredient was ordered and dispensed in a range of days. */
export type IngredientUsage = SaBaiAPIEndpointsAnalyticsMedicationsGetIngredientUsage;

export type UsageRankKey = "unitsDispensed" | "ordersDispensed" | "patientsDispensedTo" | "ordersPlaced";

/**
 * What the list can be ranked by. Units are counted in each ingredient's own unit (tablets,
 * bottles...), so "most units" compares unlike things; orders and patients compare like with like.
 */
export const USAGE_RANKINGS: readonly { key: UsageRankKey; label: string; hint: string }[] = [
  { key: "unitsDispensed", label: "Units dispensed", hint: "Units handed out, counted in each medication's own unit" },
  { key: "ordersDispensed", label: "Orders dispensed", hint: "Orders handed out" },
  { key: "patientsDispensedTo", label: "Patients", hint: "Patients who received it, each counted once" },
  { key: "ordersPlaced", label: "Orders placed", hint: "Orders doctors placed, including cancelled ones" },
];

/** Whether anything was ordered or handed out in the range. */
export function hasUsage(item: IngredientUsage): boolean {
  return item.ordersPlaced > 0 || item.ordersDispensed > 0;
}

/** Highest first; ties by units dispensed, then by name. Does not change `items`. */
export function rankIngredientUsage(items: readonly IngredientUsage[], key: UsageRankKey): IngredientUsage[] {
  return [...items].sort(
    (a, b) => b[key] - a[key] || b.unitsDispensed - a.unitsDispensed || a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );
}

/**
 * Average units handed out on a day it was dispensed at all (clinics don't run every day, so
 * days without any are left out). Null when none was dispensed.
 */
export function unitsPerDispensingDay(item: IngredientUsage): number | null {
  if (item.daysDispensed <= 0 || item.unitsDispensed <= 0) return null;
  return item.unitsDispensed / item.daysDispensed;
}

/** Whole clinic days the orderable stock lasts at that average; null when none was dispensed. */
export function clinicDaysOfStockLeft(item: IngredientUsage): number | null {
  const rate = unitsPerDispensingDay(item);
  if (rate === null) return null;
  return Math.max(0, Math.floor(item.availableNow / rate));
}

/** An average for display: whole numbers as they are, others to one decimal place. */
export function formatAverage(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export interface UsageTotals {
  /** Ingredients with at least one order handed out. */
  ingredientsDispensed: number;
  ordersPlaced: number;
  ordersCancelled: number;
  ordersDispensed: number;
}

export function usageTotals(items: readonly IngredientUsage[]): UsageTotals {
  const totals: UsageTotals = { ingredientsDispensed: 0, ordersPlaced: 0, ordersCancelled: 0, ordersDispensed: 0 };
  for (const item of items) {
    if (item.ordersDispensed > 0) totals.ingredientsDispensed += 1;
    totals.ordersPlaced += item.ordersPlaced;
    totals.ordersCancelled += item.ordersCancelled;
    totals.ordersDispensed += item.ordersDispensed;
  }
  return totals;
}

/** One CSV row per ingredient, in the order given, ready to open in a spreadsheet. */
export function medicationUsageCsv(items: readonly IngredientUsage[]): string {
  const header = [
    "Active ingredient",
    "Unit",
    "Units dispensed",
    "Orders dispensed",
    "Patients",
    "Days dispensed",
    "Average units per dispensing day",
    "Orders placed",
    "Orders cancelled",
    "Can be ordered now",
    "Low-stock level",
    "Low stock",
    "Clinic days of stock left",
    "Brands dispensed",
  ];
  const rows = items.map((item) => {
    const rate = unitsPerDispensingDay(item);
    const left = clinicDaysOfStockLeft(item);
    return [
      csvText(item.name),
      csvText(item.unitOfMeasurement),
      String(item.unitsDispensed),
      String(item.ordersDispensed),
      String(item.patientsDispensedTo),
      String(item.daysDispensed),
      rate === null ? "" : formatAverage(rate),
      String(item.ordersPlaced),
      String(item.ordersCancelled),
      String(item.availableNow),
      String(item.fallBelow),
      item.isLowStock ? "yes" : "no",
      left === null ? "" : String(left),
      csvText(item.brands.map((b) => `${b.brandName}: ${b.unitsDispensed}`).join("; ")),
    ];
  });
  return [header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\r\n");
}

/** Staff-typed text for a CSV cell: one that a spreadsheet would run as a formula is made plain text. */
function csvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
