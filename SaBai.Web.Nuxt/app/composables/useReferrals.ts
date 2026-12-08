import { useQuery } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import {
  createReferral,
  fetchDentalReferrals,
  fetchPnLedger,
  fetchReferral,
  fetchReferrals,
  fetchReferralsByConsult,
  recordPnRepayment,
  reversePnLedgerEntry,
  updateReferralBooth,
  updateReferralDetails,
  updateReferralMoney,
  updateReferralOutcome,
  updateReferralParty,
  updateReferralRun,
  updateReferralState,
  type CreateReferralContext,
  type RecordPnRepaymentVars,
  type ReferralDetail,
  type ReversePnLedgerEntryVars,
  type UpdateReferralBoothVars,
  type UpdateReferralDetailsVars,
  type UpdateReferralMoneyVars,
  type UpdateReferralOutcomeVars,
  type UpdateReferralPartyVars,
  type UpdateReferralRunVars,
  type UpdateReferralStateVars,
} from '~/offline/mutations/referrals'
import type { SaBaiAPIDomainReferralPriorityKey } from '@sabai/sdk/types'
import type { OfflineMutationDef } from '~/offline/defineOfflineMutation'
import type { OfflineMutationOutcome } from '~/offline/mutate'
import { uuidv7 } from '~/utils/uuid'

export type { CreateReferralContext } from '~/offline/mutations/referrals'

export interface CreateReferralInput {
  /** The client id of the referral; generated when omitted. */
  id?: string
  /** A medical referral's consult. Give this or `dentalConsultId`. */
  consultId?: string | null
  /** A dental referral's dental consult (with the `visitId` it is listed under). */
  dentalConsultId?: string | null
  visitId?: string
  priority?: SaBaiAPIDomainReferralPriorityKey | null
  recommendedFacility?: string | null
  referredFor: string
  /** Up to 255 characters. */
  referralSummary?: string | null
  referralNotes?: string | null
  /** Schedules the referral on a run that is accepting new referrals. */
  referralRunId?: string | null
  /** Lets the referral appear in the referral list and open while it is still waiting to be sent. */
  context?: CreateReferralContext
}

export type UpdateReferralStateInput = UpdateReferralStateVars
export type UpdateReferralOutcomeInput = UpdateReferralOutcomeVars
export type UpdateReferralDetailsInput = UpdateReferralDetailsVars
export type UpdateReferralBoothInput = UpdateReferralBoothVars
export type UpdateReferralPartyInput = UpdateReferralPartyVars
export type UpdateReferralMoneyInput = UpdateReferralMoneyVars
export type UpdateReferralRunInput = UpdateReferralRunVars

interface MutateCallbacks<TResult> {
  onSuccess?: (outcome: OfflineMutationOutcome<TResult>) => void
  onError?: (error: unknown) => void
}

/**
 * An offline write run like a `useMutation`: `mutateAsync` resolves with the
 * outcome (sent now, or saved on this device), `mutate` reports it through
 * callbacks. `toVars` turns the caller's input into the stored request.
 */
export function useOfflineWrite<TInput, TVars, TResult>(def: OfflineMutationDef<TVars, TResult>, toVars: (input: TInput) => TVars) {
  const { mutateAsync: run, isPending } = useOfflineMutation(def)
  const mutateAsync = (input: TInput) => run(toVars(input))
  function mutate(input: TInput, callbacks: MutateCallbacks<TResult> = {}) {
    mutateAsync(input).then(callbacks.onSuccess, callbacks.onError)
  }
  return { mutate, mutateAsync, isPending }
}

/**
 * List of all clinic referrals, newest first.
 */
export function useReferralsList(options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: queryKeys.referrals(),
    enabled: () => toValue(options.enabled) ?? true,
    queryFn: ({ signal }) => fetchReferrals(signal),
  })
}

/**
 * Single referral with consult, patient overview, booth, party, and money context.
 */
export function useReferral(id: MaybeRefOrGetter<string | null | undefined>) {
  return useQuery({
    queryKey: computed(() => queryKeys.referral(toValue(id) ?? '')),
    enabled: computed(() => !!toValue(id)),
    queryFn: ({ signal }): Promise<ReferralDetail> => fetchReferral(toValue(id)!, signal),
  })
}

/**
 * Referrals opened during a specific consult.
 */
export function useReferralsByConsult(consultId: MaybeRefOrGetter<string | null | undefined>, options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: computed(() => queryKeys.referralsByConsult(toValue(consultId) ?? '')),
    enabled: computed(() => !!toValue(consultId) && (toValue(options.enabled) ?? true)),
    queryFn: ({ signal }) => fetchReferralsByConsult(toValue(consultId)!, signal),
  })
}

/**
 * The dental referrals of one visit. Dentists can read these (not the referral
 * list); a visit without a dental consult has none.
 */
export function useDentalReferrals(visitId: MaybeRefOrGetter<string | null | undefined>, options: { enabled?: MaybeRefOrGetter<boolean> } = {}) {
  return useQuery({
    queryKey: computed(() => queryKeys.dentalReferrals(toValue(visitId) ?? '')),
    enabled: computed(() => !!toValue(visitId) && (toValue(options.enabled) ?? true)),
    retry: false,
    queryFn: ({ signal }) => fetchDentalReferrals(toValue(visitId)!, signal),
  })
}

/**
 * Opens a new referral against a saved consult. Works offline: the referral gets
 * a client id and is sent with the rest of the queue.
 */
export function useCreateReferral() {
  return useOfflineWrite(createReferral, (input: CreateReferralInput) => ({
    id: input.id ?? uuidv7(),
    ...(input.dentalConsultId
      ? { dentalConsultId: input.dentalConsultId }
      : { consultId: input.consultId }),
    visitId: input.visitId,
    priority: input.priority ?? null,
    recommendedFacility: input.recommendedFacility?.trim() || null,
    referredFor: input.referredFor.trim(),
    referralSummary: input.referralSummary?.trim() || null,
    referralNotes: input.referralNotes?.trim() || null,
    referralRunId: input.referralRunId || null,
    context: input.context,
  }))
}

/**
 * Updates a referral's status in the care lifecycle.
 */
export function useUpdateReferralState() {
  return useOfflineWrite(updateReferralState, (input: UpdateReferralStateInput) => input)
}

/**
 * Updates only the referral's outcome notes, avoiding race conditions
 * where a concurrent status change could be overwritten.
 */
export function useUpdateReferralOutcome() {
  return useOfflineWrite(updateReferralOutcome, (input: UpdateReferralOutcomeInput) => input)
}

/**
 * Replaces what a referral is for, its notes, priority and recommended
 * facility (the dental form's edit, any kind of referral).
 */
export function useUpdateReferralDetails() {
  return useOfflineWrite(updateReferralDetails, (input: UpdateReferralDetailsInput) => ({
    ...input,
    referredFor: input.referredFor.trim(),
    referralNotes: input.referralNotes?.trim() || null,
    recommendedFacility: input.recommendedFacility?.trim() || null,
  }))
}

/**
 * Updates only the referral booth fields so saving booth details cannot overwrite
 * concurrent edits to party or money sections.
 */
export function useUpdateReferralBooth() {
  return useOfflineWrite(updateReferralBooth, (input: UpdateReferralBoothInput) => input)
}

/**
 * Updates only the referral party fields.
 */
export function useUpdateReferralParty() {
  return useOfflineWrite(updateReferralParty, (input: UpdateReferralPartyInput) => input)
}

/**
 * Updates only the referral money fields.
 */
export function useUpdateReferralMoney() {
  return useOfflineWrite(updateReferralMoney, (input: UpdateReferralMoneyInput) => input)
}

/**
 * Schedules a referral on a run, moves it to another, or unschedules it
 * (`referralRunId: null`). Only the run changes, so it never overwrites
 * other edits to the referral.
 */
export function useUpdateReferralRun() {
  return useOfflineWrite(updateReferralRun, (input: UpdateReferralRunInput) => input)
}

export type RecordPnRepaymentInput = RecordPnRepaymentVars
export type ReversePnLedgerEntryInput = ReversePnLedgerEntryVars

/**
 * Per-PN balances and double-entry ledger entries.
 */
export function usePnLedger() {
  return useQuery({
    queryKey: queryKeys.pnLedger(),
    queryFn: ({ signal }) => fetchPnLedger(signal),
  })
}

/**
 * Records a repayment to a PN member (supports underpayment and overpayment).
 */
export function useRecordPnRepayment() {
  return useOfflineWrite(recordPnRepayment, (input: RecordPnRepaymentInput) => input)
}

/**
 * Reverses a PN repayment or adjustment ledger entry.
 */
export function useReversePnLedgerEntry() {
  return useOfflineWrite(reversePnLedgerEntry, (input: ReversePnLedgerEntryInput) => input)
}
