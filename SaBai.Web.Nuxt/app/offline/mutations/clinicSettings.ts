import { saBaiAPIEndpointsClinicSettingsGetEndpoint } from '@sabai/sdk/clients'
import type { SaBaiAPIEndpointsClinicSettingsGetResponse } from '@sabai/sdk/types'
import { CLINIC_STAFF_ROLES, registerOfflinePrefetch } from '~/offline/prefetch'
import { apiConfig, queryKeys } from '~/utils/api'

/**
 * Clinic-wide settings. Read here (and downloaded for offline use, so a device
 * that registers patients offline still knows the fixed village); changed from
 * the village codes settings page, which needs a connection.
 */
export type ClinicSettings = SaBaiAPIEndpointsClinicSettingsGetResponse

export function fetchClinicSettings(signal?: AbortSignal) {
  return saBaiAPIEndpointsClinicSettingsGetEndpoint({ ...apiConfig, signal }).unwrap()
}

registerOfflinePrefetch('clinic-settings', async (queryClient) => {
  await queryClient.fetchQuery({
    queryKey: queryKeys.clinicSettings(),
    queryFn: ({ signal }) => fetchClinicSettings(signal),
  })
}, { roles: CLINIC_STAFF_ROLES })
