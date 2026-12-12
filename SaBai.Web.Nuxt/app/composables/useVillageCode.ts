import type { MaybeRefOrGetter } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { fetchClinicSettings } from '~/offline/mutations/clinicSettings'
import { fetchVillageCodes, type VillageCode } from '~/offline/mutations/villageCodes'

export type { VillageCode } from '~/offline/mutations/villageCodes'

const STORAGE_KEY = 'villageCodeState'

function readStoredVillageId(): string | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return null
    const parsed = JSON.parse(stored) as { selectedVillageCodeId?: string | number | null }
    // Ids were numbers before UUID keys; a stored number no longer matches anything.
    return typeof parsed.selectedVillageCodeId === 'string' ? parsed.selectedVillageCodeId : null
  }
  catch {
    return null
  }
}

/** Village codes, newest first. Served from the cache (also offline) and refreshed from the API. */
export function useVillageCodesList(includeHidden: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => queryKeys.villageCodesList(toValue(includeHidden))),
    queryFn: ({ signal }) => fetchVillageCodes(toValue(includeHidden), signal),
  })
}

/** Clinic-wide settings. Served from the cache (also offline) and refreshed from the API. */
export function useClinicSettings() {
  return useQuery({
    queryKey: computed(() => queryKeys.clinicSettings()),
    queryFn: ({ signal }) => fetchClinicSettings(signal),
  })
}

/** The parts of a village that registering and starting a visit need. */
export type SelectedVillage = Pick<VillageCode, 'id' | 'code' | 'name' | 'colorHex'>

/**
 * The village new patients and visits are recorded against. Persisted in
 * localStorage so it survives reloads and offline restarts. While an admin has
 * set one village for the whole site (`isFixed`), that village is used and the
 * personal choice is ignored (but kept, for when the setting is turned off).
 */
export function useVillageCode() {
  const selectedVillageCodeId = useState<string | null>('selected-village', () =>
    import.meta.client ? readStoredVillageId() : null,
  )

  const query = useVillageCodesList(false)
  const settingsQuery = useClinicSettings()
  const fixedVillage = computed<SelectedVillage | null>(() => {
    const s = settingsQuery.data.value
    if (!s?.fixedVillageEnabled || !s.fixedVillageCodeId) return null
    return {
      id: s.fixedVillageCodeId,
      code: s.fixedVillageCode ?? '',
      name: s.fixedVillageName ?? '',
      colorHex: s.fixedVillageColorHex ?? '#000000',
    }
  })
  const villageCodes = computed<VillageCode[] | undefined>(() => query.data.value?.villageCodes)

  function setSelectedVillageCodeId(id: string | null) {
    selectedVillageCodeId.value = id
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ selectedVillageCodeId: id }))
    }
    catch {
      // Storage unavailable (private mode); selection still works for this session.
    }
  }

  // A hidden/deleted village drops out of the (visible-only) list, so clear it.
  watch(
    [villageCodes, selectedVillageCodeId],
    ([codes, selected]) => {
      if (codes && selected !== null && !codes.some(v => v.id === selected)) {
        setSelectedVillageCodeId(null)
      }
    },
    { immediate: true },
  )

  const chosenVillage = computed(() =>
    villageCodes.value?.find(v => v.id === selectedVillageCodeId.value),
  )
  const selectedVillage = computed<SelectedVillage | undefined>(() => fixedVillage.value ?? chosenVillage.value)

  return {
    selectedVillageCodeId: computed(() => fixedVillage.value?.id ?? selectedVillageCodeId.value),
    selectedVillage,
    /** True while the village is set site-wide: staff cannot choose it. */
    isFixed: computed(() => fixedVillage.value !== null),
    setSelectedVillageCodeId,
    villageCodes,
    // Loading only while there is nothing to show; cached data renders straight away.
    isLoading: computed(() =>
      (query.isLoading.value && !query.data.value) || (settingsQuery.isLoading.value && !settingsQuery.data.value),
    ),
    isError: computed(() => query.isError.value && !query.data.value),
  }
}
