import type { QueryFunctionContext } from "@tanstack/react-query";

/**
 * Helpers for reading errors thrown by @sabai/sdk.
 *
 * The SDK throws its own `ResponseError` class which is not exported from the
 * public subpaths, so these helpers duck-type on the shape instead of using
 * `instanceof`.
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

export function isUnauthorizedError(error: unknown): boolean {
  return getApiErrorStatus(error) === 401;
}

/**
 * Extracts a human-readable message from an API error. The API returns
 * RFC 7807 ProblemDetails, so prefer `detail`/`title`, then the first field
 * validation error.
 */
export function getApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong.",
): string {
  if (!error || typeof error !== "object") return fallback;

  const { data, message } = error as ApiErrorLike;

  if (data && typeof data === "object") {
    const problem = data as {
      detail?: string;
      title?: string;
      errors?: Record<string, string[]>;
    };

    if (problem.detail) return problem.detail;
    if (problem.title) return problem.title;
    if (problem.errors) {
      const first = Object.values(problem.errors)[0];
      if (first?.[0]) return first[0];
    }
  }

  return message ?? fallback;
}

/**
 * The per-visit record lookups (vitals, eyesight, dental, child vitals,
 * puberty) answer 404 when the record has not been taken yet; older handlers
 * answered 400. Both mean "no record", not "something broke".
 */
export function isNoRecordError(error: unknown): boolean {
  const status = getApiErrorStatus(error);
  return status === 404 || status === 400;
}

/** Resolves to `null` when the lookup says "no record"; rethrows anything else. */
export async function orNoRecord<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isNoRecordError(error)) return null;
    throw error;
  }
}

/**
 * Wraps an SDK record lookup's query options so "no record yet" is cached as
 * `data: null` (status `success`) instead of an error.
 *
 * Why this matters: TanStack Query puts a query that has no data back into
 * `status: "pending"` on every refetch, so `isLoading` flips to true again on
 * each invalidation, reconnect or mutation refresh. A form gated on
 * `isLoading` then unmounts and remounts (losing the guided vision test, or
 * resetting typed input). A query with `null` data stays `success` while it
 * refetches in the background.
 *
 * Spread the result over the SDK options:
 * `useQuery({ ...withNoRecordAsNull(saBai...QueryOptions(...)), enabled })`.
 */
export function withNoRecordAsNull<TData>(options: {
  queryKey: readonly unknown[];
  queryFn?: ((context: never) => TData | Promise<TData>) | symbol;
}): {
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TData | null>;
} {
  const { queryFn } = options;
  if (typeof queryFn !== "function") {
    throw new TypeError("withNoRecordAsNull needs the lookup's queryFn");
  }
  // Any other option on the lookup (staleTime, initialData...) passes through.
  return {
    ...options,
    queryFn: (context: QueryFunctionContext) =>
      orNoRecord(Promise.resolve(queryFn(context as never))),
  };
}
