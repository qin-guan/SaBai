/**
 * Unit tests for the two guards against the "refetch unmounts the form"
 * incident: mapping "no record" to null, and gating on the first load only.
 */
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { useFirstLoad } from "@/hooks/useFirstLoad";
import {
  isNoRecordError,
  orNoRecord,
  withNoRecordAsNull,
} from "@/lib/api/errors";

const apiError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { status });

describe("orNoRecord", () => {
  test("passes a record through", async () => {
    await expect(orNoRecord(Promise.resolve({ id: 1 }))).resolves.toEqual({
      id: 1,
    });
  });

  test.each([404, 400])("maps %i to null", async (status) => {
    expect(isNoRecordError(apiError(status))).toBe(true);
    await expect(orNoRecord(Promise.reject(apiError(status)))).resolves.toBe(
      null,
    );
  });

  test.each([401, 403, 409, 500, 503])("still throws %i", async (status) => {
    await expect(
      orNoRecord(Promise.reject(apiError(status))),
    ).rejects.toMatchObject({ status });
  });

  test("still throws network errors", async () => {
    await expect(
      orNoRecord(Promise.reject(new TypeError("Failed to fetch"))),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("withNoRecordAsNull", () => {
  test("keeps the key and other options and wraps the queryFn", async () => {
    const options = withNoRecordAsNull({
      queryKey: ["eyesight", "v1"],
      queryFn: () => Promise.reject(apiError(404)),
      staleTime: 5,
    } as { queryKey: readonly unknown[]; queryFn: () => Promise<unknown> });
    expect(options.queryKey).toEqual(["eyesight", "v1"]);
    expect((options as unknown as { staleTime: number }).staleTime).toBe(5);
    await expect(options.queryFn({} as never)).resolves.toBeNull();
  });

  test("refuses options without a queryFn", () => {
    expect(() => withNoRecordAsNull({ queryKey: ["x"] })).toThrow(TypeError);
  });
});

/** Runs a query to completion, then refetches it, recording isLoading. */
async function loadingFlagsAcrossRefetch(queryFn: () => Promise<unknown>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const observer = new QueryObserver(client, { queryKey: ["k"], queryFn });
  const seen: boolean[] = [];
  const unsubscribe = observer.subscribe((r) => seen.push(r.isLoading));
  await vi.waitFor(() =>
    expect(observer.getCurrentResult().fetchStatus).toBe("idle"),
  );
  seen.length = 0;
  await client.invalidateQueries();
  unsubscribe();
  return { seen, result: observer.getCurrentResult() };
}

describe("the TanStack behaviour behind the incident", () => {
  test("(the trap) an errored lookup reports isLoading again on refetch", async () => {
    const { seen } = await loadingFlagsAcrossRefetch(() =>
      Promise.reject(apiError(404)),
    );
    expect(seen).toContain(true);
  });

  test("a lookup that maps 404 to null stays settled on refetch", async () => {
    const { seen, result } = await loadingFlagsAcrossRefetch(() =>
      orNoRecord(Promise.reject(apiError(404))),
    );
    expect(seen).not.toContain(true);
    expect(result.status).toBe("success");
    expect(result.data).toBeNull();
  });
});

describe("useFirstLoad", () => {
  test("is true only for the first load", () => {
    const { result, rerender } = renderHook(
      ({ loading }) => useFirstLoad(loading),
      { initialProps: { loading: true } },
    );
    expect(result.current).toBe(true);
    rerender({ loading: false });
    expect(result.current).toBe(false);
    rerender({ loading: true }); // a background refetch of an errored query
    expect(result.current).toBe(false);
  });

  test("is false when the data was already cached", () => {
    const { result, rerender } = renderHook(
      ({ loading }) => useFirstLoad(loading),
      { initialProps: { loading: false } },
    );
    rerender({ loading: true });
    expect(result.current).toBe(false);
  });

  test("shows loading again for a new key", () => {
    const { result, rerender } = renderHook(
      ({ loading, key }) => useFirstLoad(loading, key),
      { initialProps: { loading: true, key: "v1" } },
    );
    rerender({ loading: false, key: "v1" });
    rerender({ loading: true, key: "v2" });
    expect(result.current).toBe(true);
    rerender({ loading: false, key: "v2" });
    rerender({ loading: true, key: "v2" });
    expect(result.current).toBe(false);
  });
});
