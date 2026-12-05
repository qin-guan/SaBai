import { CONSULT_EDIT_WINDOW_MS } from "@/lib/constants/consults";

/**
 * Whether a consult created at `createdAt` can still be edited. The API
 * enforces the same window (`Consult.IsEditLocked`); this only decides whether
 * the UI offers the Edit button.
 */
export function isWithinConsultEditWindow(
  createdAt: Date | string,
  now: number = Date.now(),
): boolean {
  return now - new Date(createdAt).getTime() <= CONSULT_EDIT_WINDOW_MS;
}
