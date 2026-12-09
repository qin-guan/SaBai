import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsFeedbackListGetEndpoint } from '@sabai/sdk/clients'
import type { SaBaiAPIEndpointsFeedbackListGetResponse } from '@sabai/sdk/types'

/** The ratings staff gave the app: a summary per action and the newest ratings (admin only). Not kept on the device. */
export function useFeedbackList() {
  return useQuery<SaBaiAPIEndpointsFeedbackListGetResponse>({
    queryKey: queryKeys.feedback(),
    meta: { persist: false },
    queryFn: ({ signal }) => saBaiAPIEndpointsFeedbackListGetEndpoint({ ...apiConfig, signal, query: { limit: 200 } }).unwrap(),
  })
}
