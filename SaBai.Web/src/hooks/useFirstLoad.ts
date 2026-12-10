import { useState } from "react";

/**
 * True only while the *first* load for `key` is in flight.
 *
 * `isLoading` from TanStack Query can turn true again later: a query that has
 * no data (it errored) goes back to `pending` on every refetch. Gating a form
 * on raw `isLoading` swaps the form for a spinner and back, which unmounts it:
 * the guided vision test restarts at step 1, and effects that `reset()` the
 * form when loading ends wipe what the volunteer typed.
 *
 * Gate on this instead. Pass `key` (usually the visit id) when the component
 * can switch records, so the spinner shows again for a new record.
 *
 * ```tsx
 * const { data, isLoading } = useQuery(...);
 * const showLoading = useFirstLoad(isLoading, visitId);
 * if (showLoading) return <LoadingSpinner />;
 * ```
 */
export function useFirstLoad(isLoading: boolean, key?: unknown): boolean {
  const [settled, setSettled] = useState<{ key: unknown } | null>(
    isLoading ? null : { key },
  );
  const settledForKey = settled !== null && Object.is(settled.key, key);
  // Adjusting state while rendering is React's sanctioned way to remember a
  // value from an earlier render; it re-renders before committing.
  if (!isLoading && !settledForKey) setSettled({ key });
  return isLoading && !settledForKey;
}
