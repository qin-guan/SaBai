import { useQuery } from "@tanstack/vue-query";
import { saBaiAPIEndpointsAnalyticsMedicationsGetEndpoint } from "@sabai/sdk/clients";
import type { SaBaiAPIEndpointsAnalyticsMedicationsGetResponse } from "@sabai/sdk/types";
import type { MaybeRefOrGetter } from "vue";

/**
 * Orders and units dispensed per active ingredient for a `yyyy-mm-dd` range (inclusive), with
 * what can be ordered of each now. Days follow the browser's UTC offset, like
 * `useDailyAnalytics`. Not kept on the device.
 */
export function useMedicationAnalytics(range: MaybeRefOrGetter<{ from: string; to: string }>, enabled: MaybeRefOrGetter<boolean> = true, age: MaybeRefOrGetter<AgeGroup> = "All") {
  // Fixed per page load, so the query key stays stable.
  const utcOffsetMinutes = browserUtcOffsetMinutes();
  return useQuery<SaBaiAPIEndpointsAnalyticsMedicationsGetResponse>({
    queryKey: computed(() => queryKeys.analyticsMedications({ ...toValue(range), utcOffsetMinutes, age: toValue(age) })),
    meta: { persist: false },
    enabled: () => toValue(enabled),
    // Keep the last result on screen while a new range loads.
    placeholderData: (previous) => previous,
    queryFn: ({ signal }) =>
      saBaiAPIEndpointsAnalyticsMedicationsGetEndpoint({
        ...apiConfig,
        signal,
        query: { ...toValue(range), utcOffsetMinutes, age: toValue(age) },
      }).unwrap(),
  });
}
