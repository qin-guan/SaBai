import type { QueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsAuthUsersListGetEndpoint,
  saBaiAPIEndpointsPnLedgerListGetEndpoint,
  saBaiAPIEndpointsPnLedgerRepayPostEndpoint,
  saBaiAPIEndpointsPnLedgerReversePostEndpoint,
  saBaiAPIEndpointsReferralPartnersCreatePostEndpoint,
  saBaiAPIEndpointsReferralPartnersDeleteDeleteEndpoint,
  saBaiAPIEndpointsReferralPartnersListGetEndpoint,
  saBaiAPIEndpointsReferralPartnersUpdatePutEndpoint,
  saBaiAPIEndpointsReferralRunsCreateDayPostEndpoint,
  saBaiAPIEndpointsReferralRunsCreatePostEndpoint,
  saBaiAPIEndpointsReferralRunsDeleteDeleteEndpoint,
  saBaiAPIEndpointsReferralRunsListGetEndpoint,
  saBaiAPIEndpointsReferralRunsUpdatePutEndpoint,
  saBaiAPIEndpointsReferralsCreatePostEndpoint,
  saBaiAPIEndpointsReferralsGetEndpoint,
  saBaiAPIEndpointsReferralsListByConsultGetEndpoint,
  saBaiAPIEndpointsReferralsListGetEndpoint,
  saBaiAPIEndpointsDentalReferralsListGetEndpoint,
  saBaiAPIEndpointsReferralsUpdateBoothPatchEndpoint,
  saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpoint,
  saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpoint,
  saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpoint,
  saBaiAPIEndpointsReferralsUpdatePartyPatchEndpoint,
  saBaiAPIEndpointsReferralsUpdateRunPatchEndpoint,
  saBaiAPIEndpointsReferralsUpdateStatePatchEndpoint,
} from '@sabai/sdk/clients'
import type {
  SaBaiAPIDomainReferralKindKey,
  SaBaiAPIDomainReferralPriorityKey,
  SaBaiAPIDomainReferralStateKey,
  SaBaiAPIEndpointsPnLedgerListGetPnLedgerEntryResponse,
  SaBaiAPIEndpointsPnLedgerListGetPnMemberBalanceResponse,
  SaBaiAPIEndpointsPnLedgerListGetResponse,
  SaBaiAPIEndpointsReferralPartnersListGetResponse,
  SaBaiAPIEndpointsReferralRunsListGetResponse,
  SaBaiAPIEndpointsReferralsGetResponse,
  SaBaiAPIEndpointsReferralsListByConsultGetResponse,
  SaBaiAPIEndpointsReferralsListGetResponse,
} from '@sabai/sdk/types'
import { recordById, defineOfflineMutation, requestOptions } from '~/offline/defineOfflineMutation'
import { registerOfflinePrefetch } from '~/offline/prefetch'
import { apiConfig, queryKeys } from '~/utils/api'
import { getApiErrorStatus } from '~/utils/apiErrors'
import { withStartedReferral, type GuardiansContacted, type ReferralServiceClass } from '~/utils/referral'
import type { VisitConsult } from '~/offline/mutations/visitRecords'
import { sortRuns } from '~/utils/referralRun'

/**
 * Referrals and referral partners: reads, offline-capable writes and the
 * offline download. Cached shapes:
 * - `queryKeys.referrals()`: the list (newest first),
 * - `queryKeys.referral(id)`: one referral with its booth, party and money parts,
 * - `queryKeys.referralsByConsult(consultId)`: the referrals of one consult,
 * - `queryKeys.dentalReferrals(visitId)`: the dental referrals of one visit,
 * - `queryKeys.referralPartners()`: partners, active first,
 * - `queryKeys.referralRuns()`: referral runs in departure order,
 * - `queryKeys.pnLedger()`: per-PN balances and double-entry ledger entries.
 */

export type ReferralDetail = SaBaiAPIEndpointsReferralsGetResponse
export type ReferralListEntry = SaBaiAPIEndpointsReferralsListGetResponse
export type ConsultReferral = SaBaiAPIEndpointsReferralsListByConsultGetResponse
export type ReferralPartner = SaBaiAPIEndpointsReferralPartnersListGetResponse
export type ReferralRun = SaBaiAPIEndpointsReferralRunsListGetResponse
export type PnLedgerData = SaBaiAPIEndpointsPnLedgerListGetResponse
export type PnLedgerEntryResponse = SaBaiAPIEndpointsPnLedgerListGetPnLedgerEntryResponse
export type PnMemberBalanceResponse = SaBaiAPIEndpointsPnLedgerListGetPnMemberBalanceResponse

// ── Reads ────────────────────────────────────────────────────────────────

export function fetchReferrals(signal?: AbortSignal) {
  return saBaiAPIEndpointsReferralsListGetEndpoint({ ...apiConfig, signal }).unwrap()
}

export function fetchPnLedger(signal?: AbortSignal) {
  return saBaiAPIEndpointsPnLedgerListGetEndpoint({ ...apiConfig, signal }).unwrap()
}

export function fetchReferral(id: string, signal?: AbortSignal) {
  return saBaiAPIEndpointsReferralsGetEndpoint({ ...apiConfig, path: { id }, signal }).unwrap()
}

export function fetchDentalReferrals(visitId: string, signal?: AbortSignal) {
  return saBaiAPIEndpointsDentalReferralsListGetEndpoint({ ...apiConfig, path: { visitId }, signal }).unwrap()
}

export function fetchReferralsByConsult(consultId: string, signal?: AbortSignal) {
  return saBaiAPIEndpointsReferralsListByConsultGetEndpoint({ ...apiConfig, path: { consultId }, signal }).unwrap()
}

/** Active partners first, then by name. */
export function sortReferralPartners(partners: readonly ReferralPartner[]): ReferralPartner[] {
  return [...partners].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))
}

export async function fetchReferralPartners(signal?: AbortSignal) {
  return sortReferralPartners(await saBaiAPIEndpointsReferralPartnersListGetEndpoint({ ...apiConfig, signal }).unwrap())
}

/** Runs in departure order (date, then time). */
export async function fetchReferralRuns(signal?: AbortSignal) {
  return sortRuns(await saBaiAPIEndpointsReferralRunsListGetEndpoint({ ...apiConfig, signal }).unwrap())
}

/** Referrals still being worked; their pages are downloaded for offline use. */
const OPEN_STATES: readonly SaBaiAPIDomainReferralStateKey[] = ['New', 'Seen', 'Outgoing']
const PREFETCH_DETAIL_CONCURRENCY = 4
/** Who may read the referral list (a dentist can only open dental referrals one by one: the list answers 403). */
export const REFERRAL_WORK_ROLES = ['admin', 'member', 'pn', 'doctor']

registerOfflinePrefetch('referrals', async (queryClient) => {
  const [referrals] = await Promise.all([
    queryClient.fetchQuery({ queryKey: queryKeys.referrals(), queryFn: ({ signal }) => fetchReferrals(signal) }),
    queryClient.fetchQuery({ queryKey: queryKeys.referralPartners(), queryFn: ({ signal }) => fetchReferralPartners(signal) }),
    // The consult form and the referral page schedule referrals on these.
    queryClient.fetchQuery({ queryKey: queryKeys.referralRuns(), queryFn: ({ signal }) => fetchReferralRuns(signal) }),
    // The referral page names the PN members and staff from this list.
    queryClient.fetchQuery({
      queryKey: queryKeys.staffUsers(),
      queryFn: ({ signal }) =>
        saBaiAPIEndpointsAuthUsersListGetEndpoint({ ...apiConfig, signal }).unwrap().then(x => x.users),
    }),
  ])
  const pending = referrals.filter(r => OPEN_STATES.includes(r.referralState)).map(r => r.id)
  const worker = async () => {
    for (let id = pending.shift(); id; id = pending.shift()) {
      const referralId = id
      await queryClient.fetchQuery({ queryKey: queryKeys.referral(referralId), queryFn: ({ signal }) => fetchReferral(referralId, signal) })
    }
  }
  await Promise.all(Array.from({ length: PREFETCH_DETAIL_CONCURRENCY }, worker))
}, { roles: REFERRAL_WORK_ROLES })

// ── Cache edits ──────────────────────────────────────────────────────────

/** Fields of the referral detail a write can set. */
export type ReferralPatch = Partial<Pick<ReferralDetail,
  | 'referralState' | 'referralOutcome'
  | 'referredToId' | 'memberInChargeId' | 'guardiansContacted' | 'classOfService'
  | 'descriptionOfService' | 'patientSummaryFromScreening' | 'remarksAtBooth'
  | 'memberOnRunId' | 'presentAtReferralParty' | 'referralPartyResults' | 'followUp' | 'doctorsUpdated'
  | 'amountPaidUsd' | 'amountPaidRiels' | 'memberWhoPaidId'
  | 'referralRunId' | 'runDate' | 'runTime'
  | 'referredFor' | 'referralNotes' | 'priority' | 'recommendedFacility'>>

const CONSULT_REFERRALS_KEY = ['referrals', 'consult'] as const
const DENTAL_REFERRALS_KEY = ['referrals', 'dental'] as const

const LIST_PATCH_KEYS = [
  'referralState',
  'referralOutcome',
  'referredToId',
  'memberOnRunId',
  'amountPaidUsd',
  'amountPaidRiels',
  'memberWhoPaidId',
  'referralRunId',
  'runDate',
  'runTime',
  'referredFor',
  'referralNotes',
  'priority',
  'recommendedFacility',
] as const

/** Shown on the consult's referral list as well as the full list. */
const CONSULT_PATCH_KEYS = [
  'referralState', 'referralOutcome', 'referralRunId', 'runDate', 'runTime',
  'referredFor', 'referralNotes', 'priority', 'recommendedFacility',
] as const

/** Sets `patch` on the referral wherever it is cached (detail, list row, consult list). */
function patchReferral(queryClient: QueryClient, id: string, patch: ReferralPatch) {
  queryClient.setQueryData<ReferralDetail>(queryKeys.referral(id), old => old && { ...old, ...patch })

  const listPatch: Partial<ReferralListEntry> = {}
  for (const key of LIST_PATCH_KEYS) {
    if (patch[key] !== undefined)
      (listPatch as Record<string, unknown>)[key] = patch[key]
  }
  if (Object.keys(listPatch).length === 0) return
  queryClient.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), old =>
    old?.map(r => (r.id === id ? { ...r, ...listPatch } : r)))
  const consultPatch: Partial<ConsultReferral> = {}
  for (const key of CONSULT_PATCH_KEYS) {
    if (listPatch[key] !== undefined)
      (consultPatch as Record<string, unknown>)[key] = listPatch[key]
  }
  if (Object.keys(consultPatch).length > 0) {
    for (const queryKey of [CONSULT_REFERRALS_KEY, DENTAL_REFERRALS_KEY]) {
      queryClient.setQueriesData<ConsultReferral[]>({ queryKey }, old =>
        old?.map(r => (r.id === id ? { ...r, ...consultPatch } : r)))
    }
  }
}

/** The server's answer replaces the cached detail; the list is refreshed. */
function afterPatch(updated: Partial<ReferralDetail> & { id: string }, queryClient: QueryClient) {
  const listPatch: ReferralPatch = {}
  for (const key of LIST_PATCH_KEYS) {
    if (updated[key] !== undefined)
      (listPatch as Record<string, unknown>)[key] = updated[key]
  }
  patchReferral(queryClient, updated.id, listPatch)
  return queryClient.invalidateQueries({ queryKey: queryKeys.referrals() })
}

function afterFullPatch(updated: ReferralDetail, _vars: unknown, queryClient: QueryClient) {
  queryClient.setQueryData<ReferralDetail>(queryKeys.referral(updated.id), updated)
  return afterPatch(updated, queryClient)
}

function upsertById<T extends { id: string }>(list: T[] | undefined, item: T, atStart = true): T[] | undefined {
  if (!list) return list
  return list.some(x => x.id === item.id)
    ? list.map(x => (x.id === item.id ? item : x))
    : atStart ? [item, ...list] : [...list, item]
}

// ── Referrals: writes ────────────────────────────────────────────────────

/** What the cached screens show about the patient and consult; lets a referral made offline appear in the list and open. */
export interface CreateReferralContext {
  patientId: string
  patientName: string
  hasPhoto: boolean
  villageCodeId: string
  villageCode: string
  villageColorHex: string
  /** Null for a dental referral: a dental consult records no doctor. */
  doctorId: string | null
  doctorNickname: string | null
  /** The consult's date (the dental consult's, for a dental referral). */
  consultDate: string
  patientDateOfBirth?: string
  /** Optional so referral writes queued before this field existed still replay. */
  patientGender?: 'male' | 'female'
  patientContactNo?: string | null
}

export interface CreateReferralVars {
  id: string
  /** The medical consult this referral belongs to. Exactly one of `consultId` and `dentalConsultId` is set. */
  consultId?: string | null
  /** The dental consult this referral belongs to (a Dental referral). */
  dentalConsultId?: string | null
  /** The visit; names the dental referral list to edit. Optional so referral writes queued before it existed still replay. */
  visitId?: string
  referredFor: string
  priority?: SaBaiAPIDomainReferralPriorityKey | null
  recommendedFacility?: string | null
  /** Up to 255 characters; shown in the lists and on the PDF. */
  referralSummary?: string | null
  referralNotes: string | null
  /** The run to schedule the referral on (it must be accepting new referrals). */
  referralRunId?: string | null
  /** Optimistic display only; not sent. */
  context?: CreateReferralContext
}

/** Older queued writes only have `consultId`, which makes them Medical. */
export function referralKindOf(vars: Pick<CreateReferralVars, 'dentalConsultId'>): SaBaiAPIDomainReferralKindKey {
  return vars.dentalConsultId ? 'Dental' : 'Medical'
}

/** The cached list the referral belongs to: its consult's, or its visit's for a dental one. */
function parentListKey(vars: Pick<CreateReferralVars, 'consultId' | 'dentalConsultId' | 'visitId'>) {
  if (vars.dentalConsultId)
    return vars.visitId ? queryKeys.dentalReferrals(vars.visitId) : undefined
  return vars.consultId ? queryKeys.referralsByConsult(vars.consultId) : undefined
}

function optimisticReferral(vars: CreateReferralVars, now: string, queryClient: QueryClient) {
  const run = vars.referralRunId
    ? queryClient.getQueryData<ReferralRun[]>(queryKeys.referralRuns())?.find(r => r.id === vars.referralRunId)
    : undefined
  const base: ConsultReferral = {
    id: vars.id,
    referredFor: vars.referredFor,
    referralSummary: vars.referralSummary ?? null,
    referralNotes: vars.referralNotes,
    referralState: 'New',
    referralOutcome: null,
    consultId: vars.dentalConsultId ? null : vars.consultId ?? null,
    createdAt: now,
    referralRunId: vars.referralRunId ?? null,
    runDate: run?.date ?? null,
    runTime: run?.time ?? null,
    kind: referralKindOf(vars),
    visitId: vars.visitId ?? '',
    dentalConsultId: vars.dentalConsultId ?? null,
    priority: vars.priority ?? null,
    recommendedFacility: vars.recommendedFacility ?? null,
  }
  return base
}

export const createReferral = defineOfflineMutation({
  key: 'referrals.create',
  creates: true,
  describe: (vars: CreateReferralVars) =>
    `Referral${vars.context ? ` for ${vars.context.patientName}` : ''}: ${vars.referredFor}`,
  recordIds: vars => [vars.id],
  // The run may have been added on this device too.
  dependsOn: vars => [vars.dentalConsultId ?? vars.consultId ?? '', ...(vars.context ? [vars.context.patientId] : []), ...(vars.referralRunId ? [vars.referralRunId] : [])],
  revert: (vars, queryClient) => {
    const listKey = parentListKey(vars)
    if (listKey)
      queryClient.setQueryData<ConsultReferral[]>(listKey, old => old?.filter(r => r.id !== vars.id))
    queryClient.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), old => old?.filter(r => r.id !== vars.id))
    queryClient.removeQueries({ queryKey: queryKeys.referral(vars.id), exact: true })
    // The consult may have been marked as referred by this referral (see `optimistic`).
    if (!vars.dentalConsultId && vars.visitId)
      void queryClient.invalidateQueries({ queryKey: queryKeys.consults(vars.visitId) })
  },
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: {
        id: vars.id,
        ...(vars.dentalConsultId ? { dentalConsultId: vars.dentalConsultId } : { consultId: vars.consultId }),
        referredFor: vars.referredFor,
        referralSummary: vars.referralSummary || null,
        referralNotes: vars.referralNotes,
        referralRunId: vars.referralRunId || null,
        priority: vars.priority ?? null,
        recommendedFacility: vars.recommendedFacility || null,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    const listKey = parentListKey(vars)
    const existing = listKey
      ? queryClient.getQueryData<ConsultReferral[]>(listKey)?.find(r => r.id === vars.id)
      : undefined
    const created = existing ?? optimisticReferral(vars, new Date().toISOString(), queryClient)
    // A consult made offline has no cached list yet; start one.
    if (listKey)
      queryClient.setQueryData<ConsultReferral[]>(listKey, old => upsertById(old ?? [], created))
    // A referral started from a consult saved as not referred is recorded on the consult too, as the server does.
    if (!vars.dentalConsultId && vars.consultId && vars.visitId) {
      const started = { ...vars, consultId: vars.consultId }
      queryClient.setQueryData<VisitConsult[]>(queryKeys.consults(vars.visitId), old => old?.map(x => withStartedReferral(x, started)))
    }

    const c = vars.context
    if (!c) return
    const entry: ReferralListEntry = {
      ...created,
      consultDate: c.consultDate,
      doctorId: c.doctorId,
      patientId: c.patientId,
      patientName: c.patientName,
      hasPhoto: c.hasPhoto,
      villageCodeId: c.villageCodeId,
      villageCode: c.villageCode,
      villageColorHex: c.villageColorHex,
      tags: [],
      referredToId: null,
      amountPaidUsd: null,
      amountPaidRiels: null,
      memberWhoPaidId: null,
      memberOnRunId: null,
    }
    queryClient.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), old => {
      const current = old?.find(r => r.id === vars.id)
      return upsertById(old, current ? { ...entry, ...current } : entry)
    })
    // Only the first write of a record fills the detail; later optimistic patches stay on top.
    queryClient.setQueryData<ReferralDetail>(queryKeys.referral(vars.id), old => old ?? {
      ...entry,
      updatedAt: created.createdAt,
      doctorNickname: c.doctorNickname,
      patientDateOfBirth: c.patientDateOfBirth ?? '',
      // A copy for the screen until the server's own arrives; the real value replaces it.
      patientGender: c.patientGender ?? 'female',
      patientContactNo: c.patientContactNo ?? null,
      patientHasPoorCard: false,
      patientHasBS2Card: false,
      patientHasSabaiCard: false,
      memberInChargeId: null,
      guardiansContacted: null,
      classOfService: null,
      descriptionOfService: null,
      patientSummaryFromScreening: null,
      remarksAtBooth: null,
      memberOnRunId: null,
      presentAtReferralParty: false,
      referralPartyResults: null,
      followUp: false,
      doctorsUpdated: false,
    })
  },
  onSuccess: async (_created, vars, queryClient) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.referrals() })
    const listKey = parentListKey(vars)
    if (listKey)
      await queryClient.invalidateQueries({ queryKey: listKey })
    // The server may have recorded the referral on its consult.
    if (!vars.dentalConsultId && vars.visitId)
      await queryClient.invalidateQueries({ queryKey: queryKeys.consults(vars.visitId) })
    // A run's referral count changed.
    if (vars.referralRunId) await queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() })
  },
})

/** Shown in the pending-changes list. */
interface Labelled {
  id: string
  patientName?: string
}

const forPatient = (vars: Labelled) => (vars.patientName ? ` for ${vars.patientName}` : '')

export interface UpdateReferralStateVars extends Labelled {
  referralState: SaBaiAPIDomainReferralStateKey
  /** Left as it is when omitted. */
  referralOutcome?: string | null
}

export const updateReferralState = defineOfflineMutation({
  key: 'referrals.state',
  describe: (vars: UpdateReferralStateVars) => `Referral status${forPatient(vars)}: ${vars.referralState}`,
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateStatePatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: { referralState: vars.referralState, referralOutcome: vars.referralOutcome },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, {
    referralState: vars.referralState,
    ...(vars.referralOutcome != null && { referralOutcome: vars.referralOutcome }),
  }),
  onSuccess: (updated, _vars, queryClient) => afterPatch(updated, queryClient),
})

export interface UpdateReferralOutcomeVars extends Labelled {
  referralOutcome: string
}

export const updateReferralOutcome = defineOfflineMutation({
  key: 'referrals.outcome',
  describe: (vars: UpdateReferralOutcomeVars) => `Referral outcome${forPatient(vars)}`,
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: { referralOutcome: vars.referralOutcome },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, { referralOutcome: vars.referralOutcome }),
  onSuccess: (updated, _vars, queryClient) => afterPatch(updated, queryClient),
})

export interface UpdateReferralRunVars extends Labelled {
  /** The run to schedule the referral on, or null to unschedule it. */
  referralRunId: string | null
  /** Shown in the pending-changes list. */
  runLabel?: string
}

export const updateReferralRun = defineOfflineMutation({
  key: 'referrals.run',
  describe: (vars: UpdateReferralRunVars) =>
    vars.referralRunId
      ? `Schedule referral${forPatient(vars)}${vars.runLabel ? ` on ${vars.runLabel}` : ''}`
      : `Unschedule referral${forPatient(vars)}`,
  recordIds: vars => [vars.id],
  // The run may have been added on this device too.
  dependsOn: vars => (vars.referralRunId ? [vars.referralRunId] : []),
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateRunPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: { referralRunId: vars.referralRunId },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    const run = vars.referralRunId
      ? queryClient.getQueryData<ReferralRun[]>(queryKeys.referralRuns())?.find(r => r.id === vars.referralRunId)
      : undefined
    patchReferral(queryClient, vars.id, {
      referralRunId: vars.referralRunId,
      runDate: run?.date ?? null,
      runTime: run?.time ?? null,
    })
  },
  onSuccess: async (updated, _vars, queryClient) => {
    await afterFullPatch(updated, _vars, queryClient)
    await queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() })
  },
})

export interface UpdateReferralDetailsVars extends Labelled {
  referredFor: string
  referralNotes: string | null
  priority: SaBaiAPIDomainReferralPriorityKey | null
  recommendedFacility: string | null
}

/** Replaces what the referral is for, its notes, priority and recommended facility as a unit (any kind). */
export const updateReferralDetails = defineOfflineMutation({
  key: 'referrals.details',
  describe: (vars: UpdateReferralDetailsVars) => `Referral details${forPatient(vars)}: ${vars.referredFor}`,
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        referredFor: vars.referredFor,
        referralNotes: vars.referralNotes,
        priority: vars.priority,
        recommendedFacility: vars.recommendedFacility,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, {
    referredFor: vars.referredFor,
    referralNotes: vars.referralNotes,
    priority: vars.priority,
    recommendedFacility: vars.recommendedFacility,
  }),
  onSuccess: afterFullPatch,
})

export interface UpdateReferralBoothVars extends Labelled {
  referredToId: string | null
  memberInChargeId: string | null
  guardiansContacted: GuardiansContacted | null
  classOfService: ReferralServiceClass | null
  descriptionOfService: string | null
  patientSummaryFromScreening: string | null
  remarksAtBooth: string | null
}

export const updateReferralBooth = defineOfflineMutation({
  key: 'referrals.booth',
  describe: (vars: UpdateReferralBoothVars) => `Referral booth details${forPatient(vars)}`,
  // The partner may itself have been created offline.
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  // The partner clinic may have been added on this device too.
  dependsOn: vars => (vars.referredToId ? [vars.referredToId] : []),
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateBoothPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        referredToId: vars.referredToId,
        memberInChargeId: vars.memberInChargeId,
        guardiansContacted: vars.guardiansContacted,
        classOfService: vars.classOfService,
        descriptionOfService: vars.descriptionOfService,
        patientSummaryFromScreening: vars.patientSummaryFromScreening,
        remarksAtBooth: vars.remarksAtBooth,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, {
    referredToId: vars.referredToId,
    memberInChargeId: vars.memberInChargeId,
    guardiansContacted: vars.guardiansContacted,
    classOfService: vars.classOfService,
    descriptionOfService: vars.descriptionOfService,
    patientSummaryFromScreening: vars.patientSummaryFromScreening,
    remarksAtBooth: vars.remarksAtBooth,
  }),
  onSuccess: afterFullPatch,
})

export interface UpdateReferralPartyVars extends Labelled {
  memberOnRunId: string | null
  presentAtReferralParty: boolean
  referralPartyResults: string | null
  followUp: boolean
  doctorsUpdated: boolean
}

export const updateReferralParty = defineOfflineMutation({
  key: 'referrals.party',
  describe: (vars: UpdateReferralPartyVars) => `Referral party details${forPatient(vars)}`,
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdatePartyPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        memberOnRunId: vars.memberOnRunId,
        presentAtReferralParty: vars.presentAtReferralParty,
        referralPartyResults: vars.referralPartyResults,
        followUp: vars.followUp,
        doctorsUpdated: vars.doctorsUpdated,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, {
    memberOnRunId: vars.memberOnRunId,
    presentAtReferralParty: vars.presentAtReferralParty,
    referralPartyResults: vars.referralPartyResults,
    followUp: vars.followUp,
    doctorsUpdated: vars.doctorsUpdated,
  }),
  onSuccess: afterFullPatch,
})

export interface UpdateReferralMoneyVars extends Labelled {
  amountPaidUsd: number | null
  amountPaidRiels: number | null
  memberWhoPaidId: string | null
}

export const updateReferralMoney = defineOfflineMutation({
  key: 'referrals.money',
  describe: (vars: UpdateReferralMoneyVars) => `Referral payment${forPatient(vars)}`,
  recordIds: vars => [vars.id],
  // The referral page shows the referral detail.
  baseQueries: vars => [queryKeys.referral(vars.id)],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralsUpdateMoneyPatchEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        amountPaidUsd: vars.amountPaidUsd,
        amountPaidRiels: vars.amountPaidRiels,
        memberWhoPaidId: vars.memberWhoPaidId,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => patchReferral(queryClient, vars.id, {
    amountPaidUsd: vars.amountPaidUsd,
    amountPaidRiels: vars.amountPaidRiels,
    memberWhoPaidId: vars.memberWhoPaidId,
  }),
  onSuccess: async (updated, _vars, queryClient) => {
    await afterFullPatch(updated, _vars, queryClient)
    await queryClient.invalidateQueries({ queryKey: queryKeys.pnLedger() })
  },
})

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100
}

function applyOptimisticLedgerEntry(
  data: PnLedgerData | undefined,
  entry: PnLedgerEntryResponse,
  markReversedId?: string,
): PnLedgerData | undefined {
  if (!data) return data
  const entries = [
    entry,
    ...data.entries.map(e => (markReversedId && e.id === markReversedId ? { ...e, isReversed: true } : e)),
  ]
  const existing = data.balances.find(b => b.memberId === entry.memberId)
  const deltaRepaidUsd = entry.entryType === 'Repayment' ? -entry.amountUsd : 0
  const deltaRepaidRiels = entry.entryType === 'Repayment' ? -entry.amountRiels : 0
  const deltaAdjUsd = entry.entryType === 'Adjustment' ? entry.amountUsd : 0
  const deltaAdjRiels = entry.entryType === 'Adjustment' ? entry.amountRiels : 0

  const nextBalance: PnMemberBalanceResponse = existing
    ? {
        ...existing,
        totalRepaidUsd: roundUsd(existing.totalRepaidUsd + deltaRepaidUsd),
        totalRepaidRiels: existing.totalRepaidRiels + deltaRepaidRiels,
        totalAdjustmentsUsd: roundUsd(existing.totalAdjustmentsUsd + deltaAdjUsd),
        totalAdjustmentsRiels: existing.totalAdjustmentsRiels + deltaAdjRiels,
        balanceUsd: roundUsd(existing.balanceUsd + entry.amountUsd),
        balanceRiels: existing.balanceRiels + entry.amountRiels,
        entryCount: existing.entryCount + 1,
        lastActivityAt: entry.createdAt,
      }
    : {
        memberId: entry.memberId,
        memberName: entry.memberName,
        totalBillsUsd: 0,
        totalBillsRiels: 0,
        totalRepaidUsd: roundUsd(deltaRepaidUsd),
        totalRepaidRiels: deltaRepaidRiels,
        totalAdjustmentsUsd: roundUsd(deltaAdjUsd),
        totalAdjustmentsRiels: deltaAdjRiels,
        balanceUsd: roundUsd(entry.amountUsd),
        balanceRiels: entry.amountRiels,
        entryCount: 1,
        lastActivityAt: entry.createdAt,
      }

  const balances = existing
    ? data.balances.map(b => (b.memberId === entry.memberId ? nextBalance : b))
    : [nextBalance, ...data.balances]

  return { balances, entries }
}

export interface RecordPnRepaymentVars {
  memberId: string
  memberName?: string
  amountUsd: number | null
  amountRiels: number | null
  notes?: string | null
}

export const recordPnRepayment = defineOfflineMutation({
  key: 'pnLedger.repay',
  describe: (vars: RecordPnRepaymentVars) =>
    `Repay ${vars.memberName ?? 'PN'}`,
  recordIds: vars => [vars.memberId],
  baseQueries: () => [queryKeys.pnLedger()],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPnLedgerRepayPostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: {
        memberId: vars.memberId,
        amountUsd: vars.amountUsd,
        amountRiels: vars.amountRiels,
        notes: vars.notes ?? null,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    const usd = vars.amountUsd ?? 0
    const riels = vars.amountRiels ?? 0
    const now = new Date().toISOString()
    queryClient.setQueryData<PnLedgerData>(queryKeys.pnLedger(), old =>
      applyOptimisticLedgerEntry(old, {
        id: `optimistic-${now}`,
        memberId: vars.memberId,
        memberName: vars.memberName ?? 'Staff',
        entryType: 'Repayment',
        debitAccount: 'PN:Payable',
        creditAccount: 'Clinic:Cash',
        amountUsd: usd > 0 ? -usd : 0,
        amountRiels: riels > 0 ? -riels : 0,
        referralId: null,
        patientName: null,
        reversedEntryId: null,
        isReversed: false,
        notes: vars.notes?.trim() || null,
        createdAt: now,
        createdByUserId: null,
        createdByName: null,
      }))
  },
  onSuccess: async (_res, _vars, queryClient) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.pnLedger() })
  },
})

export interface ReversePnLedgerEntryVars {
  id: string
  notes?: string | null
}

export const reversePnLedgerEntry = defineOfflineMutation({
  key: 'pnLedger.reverse',
  describe: (_vars: ReversePnLedgerEntryVars) => 'Reverse PN ledger entry',
  recordIds: vars => [vars.id],
  baseQueries: () => [queryKeys.pnLedger()],
  send: (vars, ctx) =>
    saBaiAPIEndpointsPnLedgerReversePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: {
        notes: vars.notes ?? null,
      },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    queryClient.setQueryData<PnLedgerData>(queryKeys.pnLedger(), (old) => {
      const target = old?.entries.find(e => e.id === vars.id)
      if (!old || !target || target.isReversed) return old
      const now = new Date().toISOString()
      return applyOptimisticLedgerEntry(
        old,
        {
          id: `optimistic-rev-${now}`,
          memberId: target.memberId,
          memberName: target.memberName,
          entryType: 'Adjustment',
          debitAccount: target.creditAccount,
          creditAccount: target.debitAccount,
          amountUsd: -target.amountUsd,
          amountRiels: -target.amountRiels,
          referralId: null,
          patientName: null,
          reversedEntryId: target.id,
          isReversed: false,
          notes: vars.notes?.trim() || `Reversal of ${target.entryType}`,
          createdAt: now,
          createdByUserId: null,
          createdByName: null,
        },
        target.id,
      )
    })
  },
  onSuccess: async (_res, _vars, queryClient) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.pnLedger() })
  },
})

// ── Referral partners: writes ────────────────────────────────────────────

export interface SaveReferralPartnerVars {
  id: string
  name: string
  remarks: string | null
  isActive: boolean
}

export interface DeleteReferralPartnerVars {
  id: string
  /** Shown in the pending-changes list. */
  name: string
}

function upsertPartner(queryClient: QueryClient, partner: ReferralPartner) {
  queryClient.setQueryData<ReferralPartner[]>(queryKeys.referralPartners(), old =>
    old && sortReferralPartners(upsertById(old, partner)!))
}

function optimisticPartner(queryClient: QueryClient, vars: SaveReferralPartnerVars): ReferralPartner {
  const now = new Date().toISOString()
  const cached = queryClient.getQueryData<ReferralPartner[]>(queryKeys.referralPartners())?.find(p => p.id === vars.id)
  return { createdAt: now, ...cached, ...vars, updatedAt: now }
}

const afterPartnerSave = async (saved: ReferralPartner, _vars: unknown, queryClient: QueryClient) => {
  upsertPartner(queryClient, saved)
  await queryClient.invalidateQueries({ queryKey: queryKeys.referralPartners() })
}

export const createReferralPartner = defineOfflineMutation({
  key: 'referralPartners.create',
  creates: true,
  describe: (vars: SaveReferralPartnerVars) => `New referral partner ${vars.name}`,
  recordIds: vars => [vars.id],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralPartnersCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { id: vars.id, name: vars.name, remarks: vars.remarks, isActive: vars.isActive },
    }).unwrap(),
  optimistic: (vars, queryClient) => upsertPartner(queryClient, optimisticPartner(queryClient, vars)),
  onSuccess: afterPartnerSave,
})

export const updateReferralPartner = defineOfflineMutation({
  key: 'referralPartners.update',
  describe: (vars: SaveReferralPartnerVars) => `Edit referral partner ${vars.name}`,
  recordIds: vars => [vars.id],
  baseQueries: () => [queryKeys.referralPartners()],
  basedOnRecord: (data, vars) => recordById(data, vars.id),
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralPartnersUpdatePutEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: { name: vars.name, remarks: vars.remarks, isActive: vars.isActive },
    }).unwrap(),
  optimistic: (vars, queryClient) => upsertPartner(queryClient, optimisticPartner(queryClient, vars)),
  onSuccess: afterPartnerSave,
})

export const deleteReferralPartner = defineOfflineMutation({
  key: 'referralPartners.delete',
  describe: (vars: DeleteReferralPartnerVars) => `Delete referral partner ${vars.name}`,
  recordIds: vars => [vars.id],
  baseQueries: () => [queryKeys.referralPartners()],
  basedOnRecord: (data, vars) => recordById(data, vars.id),
  send: async (vars, ctx) => {
    try {
      await saBaiAPIEndpointsReferralPartnersDeleteDeleteEndpoint({ ...apiConfig, ...requestOptions(ctx), path: { id: vars.id } }).unwrap()
    }
    catch (error) {
      // Already gone (e.g. a replay of a delete whose response was lost): done.
      if (getApiErrorStatus(error) !== 404) throw error
    }
  },
  optimistic: (vars, queryClient) => {
    queryClient.setQueryData<ReferralPartner[]>(queryKeys.referralPartners(), old =>
      old?.filter(p => p.id !== vars.id))
  },
  onSuccess: (_result, _vars, queryClient) => queryClient.invalidateQueries({ queryKey: queryKeys.referralPartners() }),
})

// ── Referral runs: writes ────────────────────────────────────────────────

export interface SaveReferralRunVars {
  id: string
  /** "yyyy-MM-dd". */
  date: string
  /** "HH:mm:ss". */
  time: string
  isAcceptingNewReferrals: boolean
}

export interface DeleteReferralRunVars {
  id: string
  /** Shown in the pending-changes list. */
  label: string
}

export interface CreateReferralRunDayVars {
  /** "yyyy-MM-dd". */
  date: string
}

function upsertRun(queryClient: QueryClient, run: ReferralRun) {
  queryClient.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), old => old && sortRuns(upsertById(old, run, false)!))
}

function optimisticRun(queryClient: QueryClient, vars: SaveReferralRunVars): ReferralRun {
  const now = new Date().toISOString()
  const cached = queryClient.getQueryData<ReferralRun[]>(queryKeys.referralRuns())?.find(r => r.id === vars.id)
  return { createdAt: now, referralCount: 0, ...cached, ...vars, updatedAt: now }
}

/** A run's date and time show on its referrals, so their caches are refreshed too. */
const refreshRunsAndReferrals = async (queryClient: QueryClient) => {
  await queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() })
  await queryClient.invalidateQueries({ queryKey: queryKeys.referrals() })
}

export const createReferralRun = defineOfflineMutation({
  key: 'referralRuns.create',
  creates: true,
  describe: (vars: SaveReferralRunVars) => `New referral run ${vars.date} ${vars.time.slice(0, 5)}`,
  recordIds: vars => [vars.id],
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralRunsCreatePostEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      body: { id: vars.id, date: vars.date, time: vars.time, isAcceptingNewReferrals: vars.isAcceptingNewReferrals },
    }).unwrap(),
  optimistic: (vars, queryClient) => upsertRun(queryClient, optimisticRun(queryClient, vars)),
  revert: (vars, queryClient) => {
    queryClient.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), old => old?.filter(r => r.id !== vars.id))
  },
  onSuccess: (saved, _vars, queryClient) => {
    upsertRun(queryClient, saved)
    return queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() })
  },
})

export const updateReferralRunDetails = defineOfflineMutation({
  key: 'referralRuns.update',
  describe: (vars: SaveReferralRunVars) => `Edit referral run ${vars.date} ${vars.time.slice(0, 5)}`,
  recordIds: vars => [vars.id],
  // The management page shows the runs list.
  baseQueries: () => [queryKeys.referralRuns()],
  // The count follows the referrals scheduled on the run.
  basedOnRecord: (data, vars) => recordById(data, vars.id, ['referralCount']),
  send: (vars, ctx) =>
    saBaiAPIEndpointsReferralRunsUpdatePutEndpoint({
      ...apiConfig,
      ...requestOptions(ctx),
      path: { id: vars.id },
      body: { date: vars.date, time: vars.time, isAcceptingNewReferrals: vars.isAcceptingNewReferrals },
    }).unwrap(),
  optimistic: (vars, queryClient) => {
    upsertRun(queryClient, optimisticRun(queryClient, vars))
    // Its referrals show the run's date and time.
    const patch = { runDate: vars.date, runTime: vars.time }
    queryClient.setQueryData<ReferralListEntry[]>(queryKeys.referrals(), old =>
      old?.map(r => (r.referralRunId === vars.id ? { ...r, ...patch } : r)))
  },
  onSuccess: async (saved, _vars, queryClient) => {
    upsertRun(queryClient, saved)
    await refreshRunsAndReferrals(queryClient)
  },
})

export const deleteReferralRun = defineOfflineMutation({
  key: 'referralRuns.delete',
  describe: (vars: DeleteReferralRunVars) => `Delete referral run ${vars.label}`,
  recordIds: vars => [vars.id],
  baseQueries: () => [queryKeys.referralRuns()],
  // The count follows the referrals scheduled on the run.
  basedOnRecord: (data, vars) => recordById(data, vars.id, ['referralCount']),
  send: async (vars, ctx) => {
    try {
      await saBaiAPIEndpointsReferralRunsDeleteDeleteEndpoint({ ...apiConfig, ...requestOptions(ctx), path: { id: vars.id } }).unwrap()
    }
    catch (error) {
      // Already gone (e.g. a replay of a delete whose response was lost): done.
      if (getApiErrorStatus(error) !== 404) throw error
    }
  },
  optimistic: (vars, queryClient) => {
    queryClient.setQueryData<ReferralRun[]>(queryKeys.referralRuns(), old => old?.filter(r => r.id !== vars.id))
  },
  onSuccess: (_result, _vars, queryClient) => queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() }),
})

/**
 * Adds a clinic day: a run at each default time (09:00 and 13:00) that has none
 * yet. Online only: the server picks the runs' ids, so it cannot be replayed
 * safely later (a repeat would answer 409).
 */
export async function createReferralRunDay(vars: CreateReferralRunDayVars, queryClient: QueryClient): Promise<ReferralRun[]> {
  const created = await saBaiAPIEndpointsReferralRunsCreateDayPostEndpoint({ ...apiConfig, body: { date: vars.date } }).unwrap()
  for (const run of created) upsertRun(queryClient, run)
  await queryClient.invalidateQueries({ queryKey: queryKeys.referralRuns() })
  return created
}
