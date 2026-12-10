import { useQuery } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import {
  fetchChildVitals,
  fetchConsult,
  fetchVisitConsults,
  fetchVisitDental,
  fetchVisitEyesight,
  fetchPatientVitals,
  fetchPuberty,
  fetchVisitVitals,
} from '~/offline/mutations/visitRecords'

/*
 * Per-visit clinical records. A visit with no record yet is the normal "empty
 * form" state: the fetchers turn the API's 404 into `data === null`, so the
 * query succeeds and a refetch (live refresh, reconnect, sync) never puts it
 * back to loading. Other 4xx answers are not retried. Records already fetched
 * (or saved on this device) are served from the cache, also offline.
 *
 * Gate a form on `useFirstLoad(isLoading)`, never on `isLoading` itself: a
 * lookup that really failed still has no data, and goes back to loading on
 * every refetch (see `useFirstLoad`).
 */

const hasId = (id: MaybeRefOrGetter<string | null | undefined>) =>
  computed(() => {
    const value = toValue(id)
    return typeof value === 'string' && value.trim().length > 0
  })

export function useVisitVitals(visitId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.vitals(toValue(visitId))),
    enabled: hasId(visitId),
    retry: false,
    queryFn: ({ signal }) => fetchVisitVitals(toValue(visitId), signal),
  })
}

/** Every visit's vitals of a patient, for the flowsheet. Pass `enabled` false for roles that may not read them. */
export function usePatientVitals(patientId: MaybeRefOrGetter<string | null | undefined>, options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: computed(() => queryKeys.patientVitals(toValue(patientId) ?? '')),
    enabled: computed(() => hasId(patientId).value && (toValue(options.enabled) ?? true)),
    queryFn: ({ signal }) => fetchPatientVitals(toValue(patientId)!, signal),
  })
}

/** The vitals record's child vitals (pallor, scoliosis …); `undefined` data while none was recorded. */
export function useVitalsChildVitals(vitalsId: MaybeRefOrGetter<string | null | undefined>) {
  return useQuery({
    queryKey: computed(() => queryKeys.childVitals(toValue(vitalsId) ?? '')),
    enabled: hasId(vitalsId),
    retry: false,
    queryFn: ({ signal }) => fetchChildVitals(toValue(vitalsId)!, signal),
  })
}

/** The vitals record's puberty assessment; `undefined` data while none was recorded. */
export function useVitalsPuberty(vitalsId: MaybeRefOrGetter<string | null | undefined>) {
  return useQuery({
    queryKey: computed(() => queryKeys.puberty(toValue(vitalsId) ?? '')),
    enabled: hasId(vitalsId),
    retry: false,
    queryFn: ({ signal }) => fetchPuberty(toValue(vitalsId)!, signal),
  })
}

export function useVisitEyesight(visitId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.eyesight(toValue(visitId))),
    enabled: hasId(visitId),
    retry: false,
    queryFn: ({ signal }) => fetchVisitEyesight(toValue(visitId), signal),
  })
}

export function useVisitConsults(visitId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.consults(toValue(visitId))),
    enabled: hasId(visitId),
    queryFn: ({ signal }) => fetchVisitConsults(toValue(visitId), signal),
  })
}

export function useConsult(consultId: MaybeRefOrGetter<string | null | undefined>) {
  return useQuery({
    queryKey: computed(() => queryKeys.consult(toValue(consultId) ?? '')),
    enabled: hasId(consultId),
    retry: false,
    queryFn: ({ signal }) => fetchConsult(toValue(consultId)!, signal),
  })
}

export function useVisitDental(visitId: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => queryKeys.dental(toValue(visitId))),
    enabled: hasId(visitId),
    retry: false,
    queryFn: ({ signal }) => fetchVisitDental(toValue(visitId), signal),
  })
}
