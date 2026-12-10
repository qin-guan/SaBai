import type { QueryFunctionContext } from "@tanstack/vue-query";

/**
 * Helpers for reading errors thrown by @sabai/sdk. The SDK's error class is not
 * exported, so these duck-type on the shape instead of using `instanceof`.
 */
interface ApiErrorLike {
  status?: number;
  data?: unknown;
  message?: string;
}

export function getApiErrorStatus(error: unknown): number | undefined {
  if (error && typeof error === "object" && "status" in error) {
    const { status } = error as ApiErrorLike;
    if (typeof status === "number") return status;
  }
  return undefined;
}

/**
 * "Nothing recorded yet": the per-visit record endpoints answer 404 (or 400) for
 * a visit that has no such record. That is an empty state, not a failed load.
 */
export function isNoRecordError(error: unknown): boolean {
  const status = getApiErrorStatus(error);
  return status === 404 || status === 400;
}

/**
 * A record lookup where "nothing recorded yet" is `null` instead of an error.
 *
 * Keep "no record" out of the query's error state: a query that has no data is
 * put back to `pending` every time it refetches (live refresh, reconnect, the
 * outbox finishing a sync), so its `isLoading` turns true again, and a form
 * shown only while it is not loading is unmounted, losing what is on screen.
 * With `null` the query has data, and a refetch leaves it settled.
 * Any other failure is still thrown.
 */
export async function orNoRecord<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isNoRecordError(error)) return null;
    throw error;
  }
}

/**
 * The SDK's query options for a record lookup (`...GetByVisitGetEndpointQueryOptions`)
 * with "nothing recorded yet" as `null` data (see `orNoRecord`). Every observer
 * of the same query key must use this, or the first to mount decides.
 */
export function withNoRecordAsNull<TData>(options: {
  queryKey: readonly unknown[];
  queryFn?: ((context: never) => TData | Promise<TData>) | symbol;
}): {
  // A plain key: the SDK's is tagged with the record type, which would not admit `null`.
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TData | null>;
} {
  const { queryKey, queryFn } = options;
  if (typeof queryFn !== "function") throw new TypeError("withNoRecordAsNull needs the lookup's queryFn");
  return {
    queryKey,
    queryFn: async (context) => orNoRecord(Promise.resolve(queryFn(context as never))),
  };
}

export function isUnauthorizedError(error: unknown): boolean {
  return getApiErrorStatus(error) === 401;
}

/**
 * Extracts a human-readable message from an API error. The API returns
 * RFC 7807 ProblemDetails, so prefer `detail`/`title`, then the first field
 * validation error.
 */
export function getApiErrorMessage(error: unknown, fallback = "Couldn't do that. Try again."): string {
  if (!error || typeof error !== "object") return fallback;

  const { data, message } = error as ApiErrorLike;

  if (data && typeof data === "object") {
    const problem = data as { detail?: string; title?: string; errors?: Record<string, string[]> };
    if (problem.detail) return problem.detail;
    if (problem.title) return problem.title;
    if (problem.errors) {
      const first = Object.values(problem.errors)[0];
      if (first?.[0]) return first[0];
    }
  }

  return message ?? fallback;
}
