import { useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  createReferralRun,
  createReferralRunDay,
  deleteReferralRun,
  fetchReferralRuns,
  updateReferralRunDetails,
  type ReferralRun,
} from '~/offline/mutations/referrals'
import { formatRunLabel, toApiTime } from '~/utils/referralRun'
import { uuidv7 } from '~/utils/uuid'

export type { ReferralRun } from '~/offline/mutations/referrals'

export interface CreateReferralRunInput {
  /** "yyyy-MM-dd". */
  date: string
  /** "HH:mm" (a time input's value) or "HH:mm:ss". */
  time: string
  isAcceptingNewReferrals?: boolean
}

export interface UpdateReferralRunDetailsInput {
  id: string
  date: string
  time: string
  isAcceptingNewReferrals: boolean
}

/** Runs in departure order. Served from the cache (also offline) and refreshed from the API. */
export function useReferralRunsList(options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: queryKeys.referralRuns(),
    queryFn: ({ signal }) => fetchReferralRuns(signal),
    staleTime: REFERENCE_DATA_STALE_MS,
    enabled: computed(() => toValue(options.enabled) ?? true),
  })
}

export function useCreateReferralRun() {
  return useOfflineWrite(createReferralRun, (input: CreateReferralRunInput) => ({
    id: uuidv7(),
    date: input.date,
    time: toApiTime(input.time),
    isAcceptingNewReferrals: input.isAcceptingNewReferrals ?? true,
  }))
}

/** Changes a run's date, time or whether it takes new referrals (the server needs every field). */
export function useUpdateReferralRunDetails() {
  return useOfflineWrite(updateReferralRunDetails, (input: UpdateReferralRunDetailsInput) => ({
    id: input.id,
    date: input.date,
    time: toApiTime(input.time),
    isAcceptingNewReferrals: input.isAcceptingNewReferrals,
  }))
}

/** The server refuses (409) a run that still has referrals on it: stop it accepting new ones instead. */
export function useDeleteReferralRun() {
  const queryClient = useQueryClient()
  return useOfflineWrite(deleteReferralRun, (id: string) => {
    const run = queryClient.getQueryData<ReferralRun[]>(queryKeys.referralRuns())?.find(r => r.id === id)
    return { id, label: run ? formatRunLabel(run) : 'run' }
  })
}

/** Adds the 09:00 and 13:00 runs of a day. Needs a connection (see `createReferralRunDay`). */
export function useCreateReferralRunDay() {
  const queryClient = useQueryClient()
  const isPending = ref(false)
  async function mutateAsync(date: string) {
    isPending.value = true
    try {
      return await createReferralRunDay({ date }, queryClient)
    }
    finally {
      isPending.value = false
    }
  }
  return { mutateAsync, isPending }
}
