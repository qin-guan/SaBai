import { useQuery } from "@tanstack/vue-query";
import { saBaiAPIEndpointsAnalyticsDailyGetEndpoint } from "@sabai/sdk/clients";
import type { SaBaiAPIEndpointsAnalyticsDailyGetResponse } from "@sabai/sdk/types";
import type { MaybeRefOrGetter } from "vue";

/**
 * Per-day clinic activity for a `yyyy-mm-dd` range (inclusive). Days start and end at the
 * browser's own UTC offset, so they match the clinic's wall clock. Not kept on the device.
 */
export function useDailyAnalytics(range: MaybeRefOrGetter<{ from: string; to: string }>, enabled: MaybeRefOrGetter<boolean> = true, age: MaybeRefOrGetter<AgeGroup> = "All") {
  // Fixed per page load, so the query key stays stable.
  const utcOffsetMinutes = browserUtcOffsetMinutes();
  return useQuery<SaBaiAPIEndpointsAnalyticsDailyGetResponse>({
    queryKey: computed(() => queryKeys.analyticsDaily({ ...toValue(range), utcOffsetMinutes, age: toValue(age) })),
    meta: { persist: false },
    enabled: () => toValue(enabled),
    // Keep the last result on screen while a new range loads.
    placeholderData: (previous) => previous,
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsAnalyticsDailyGetEndpoint({
        ...apiConfig,
        signal,
        query: { ...toValue(range), utcOffsetMinutes, age: toValue(age) },
      }).unwrap(),
  });
}
