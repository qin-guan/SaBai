import { useQuery } from "@tanstack/vue-query";
import { saBaiAPIEndpointsAnalyticsDentalTreatmentsGetEndpoint } from "@sabai/sdk/clients";
import type { SaBaiAPIEndpointsAnalyticsDentalTreatmentsGetResponse } from "@sabai/sdk/types";
import type { MaybeRefOrGetter } from "vue";

/**
 * How many of each dental treatment were given in a `yyyy-mm-dd` range (inclusive). Days
 * follow the browser's UTC offset, like `useDailyAnalytics`. Not kept on the device.
 */
export function useDentalTreatmentAnalytics(range: MaybeRefOrGetter<{ from: string; to: string }>, enabled: MaybeRefOrGetter<boolean> = true, age: MaybeRefOrGetter<AgeGroup> = "All") {
  // Fixed per page load, so the query key stays stable.
  const utcOffsetMinutes = browserUtcOffsetMinutes();
  return useQuery<SaBaiAPIEndpointsAnalyticsDentalTreatmentsGetResponse>({
    queryKey: computed(() => queryKeys.analyticsDentalTreatments({ ...toValue(range), utcOffsetMinutes, age: toValue(age) })),
    meta: { persist: false },
    enabled: () => toValue(enabled),
    // Keep the last result on screen while a new range loads.
    placeholderData: (previous) => previous,
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsAnalyticsDentalTreatmentsGetEndpoint({
        ...apiConfig,
        signal,
        query: { ...toValue(range), utcOffsetMinutes, age: toValue(age) },
      }).unwrap(),
  });
}
