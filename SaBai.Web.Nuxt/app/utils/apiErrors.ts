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
