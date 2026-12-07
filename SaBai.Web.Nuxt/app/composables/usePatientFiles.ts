import { useQuery } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import { saBaiAPIEndpointsFilesListGetEndpoint } from '@sabai/sdk/clients'
import type { SaBaiAPIEndpointsFilesListGetResponse } from '@sabai/sdk/types'
import { apiConfig, queryKeys } from '~/utils/api'

export type PatientFile = SaBaiAPIEndpointsFilesListGetResponse

/** Every file uploaded for the patient (documents, photos, X-rays). Served from the cache offline. */
export function usePatientFiles(patientId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.patientFiles(toValue(patientId))),
    enabled: computed(() => !!toValue(patientId)),
    queryFn: ({ signal }): Promise<PatientFile[]> =>
      saBaiAPIEndpointsFilesListGetEndpoint({ ...apiConfig, query: { patientId: toValue(patientId) }, signal }).unwrap(),
  })
}
