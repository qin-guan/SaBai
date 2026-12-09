/**
 * Decides what to reload when the server says data changed (the `change`
 * events of `/live/stream`, see `useLiveStream`), so nobody has to reload the
 * page to see what a colleague just saved.
 *
 * The server names areas of data ("orders", "medication"…), never records.
 * Each area maps to the query-key roots that show it; notices are gathered for
 * a moment so a burst of saves reloads each list once.
 */

type QueryRoot = readonly string[]

/**
 * The query-key roots (see `queryKeys`) to reload per area the API announces
 * (`SaBai.API/Live/DataAreas.cs`). Where one save shows up on several screens
 * (a dispensed order changes the stock too), the server names every area, so
 * each area lists only its own screens plus the lists that embed it.
 */
/** The patient lists: each row shows which stations the visit has been through, its orders, village and tags. */
const PATIENT_LISTS: QueryRoot = ['patients', 'with-latest-visit']

export const AREA_QUERY_ROOTS: Readonly<Record<string, readonly QueryRoot[]>> = {
  'village-codes': [['village-codes'], PATIENT_LISTS],
  // The pharmacist's queue shows each patient's name, age and allergies.
  'patients': [['patients'], ['deleted-patients'], ['pharmacy-orders']],
  'visits': [['patients'], ['pharmacy-orders']],
  // `['patients', 'vitals']` is the flowsheet.
  'vitals': [['vitals'], ['child-vitals'], ['puberty'], ['patients', 'vitals'], PATIENT_LISTS],
  'eyesight': [['eyesight'], PATIENT_LISTS],
  'dental': [['dental'], ['dental-attachments'], PATIENT_LISTS],
  // The queue lists each visit's diagnoses.
  'consults': [['consults'], ['consult'], ['pharmacy-orders'], PATIENT_LISTS],
  'referrals': [['referrals'], ['referral-partners'], ['referral-runs'], ['pn-ledger'], PATIENT_LISTS],
  'medication': [
    ['medication-stock'],
    ['medication-brands'],
    ['medication-ingredients'],
    ['stock-changes'],
    ['medication-history'],
    ['pharmacy-orders'],
    ['order-allocation-options'],
  ],
  'orders': [['orders'], ['pharmacy-orders'], ['medication-history'], ['order-allocation-options'], PATIENT_LISTS],
  'files': [['patient-files'], ['dental-attachments']],
  'tags': [['tags'], ['staff-users'], PATIENT_LISTS],
  'staff': [['staff-users'], ['staff-roles']],
  // Someone got a notification (the server never says who): everyone reloads their own inbox.
  'notifications': [['notifications']],
}

/**
 * The roots to reload for a set of areas, each once; `'all'` when an area is
 * not known here (a newer server), where reloading everything on screen is the
 * safe answer.
 */
export function queryRootsForAreas(areas: Iterable<string>): QueryRoot[] | 'all' {
  const roots = new Map<string, QueryRoot>()
  for (const area of areas) {
    const known = AREA_QUERY_ROOTS[area]
    if (!known)
      return 'all'
    for (const root of known) roots.set(root.join('/'), root)
  }
  // A root already covered by a shorter one (`['patients']` covers `['patients', 'vitals']`) would reload the same lists twice.
  const all = [...roots.values()]
  return all.filter(root => !all.some(other => other.length < root.length && other.every((part, i) => root[i] === part)))
}

export interface LiveRefreshOptions {
  /** Reloads the on-screen queries under this key root (and marks the rest stale). */
  reload: (root: QueryRoot) => void
  /** Reloads every on-screen query. */
  reloadAll: () => void
  /** How long notices are gathered before reloading. */
  delayMs?: number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

export interface LiveRefresh {
  /** The server announced these areas changed. */
  notify: (areas: Iterable<string>) => void
  /** Something may have been missed (the stream dropped, the app was in the background): reload what is on screen. */
  catchUp: () => void
  /** Drops anything gathered and not yet reloaded. */
  dispose: () => void
}

/** Long enough to gather one action's burst of saves, short enough to feel immediate. */
export const LIVE_REFRESH_DELAY_MS = 600

export function createLiveRefresh(options: LiveRefreshOptions): LiveRefresh {
  const delayMs = options.delayMs ?? LIVE_REFRESH_DELAY_MS
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = options.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>))
  const areas = new Set<string>()
  let everything = false
  let timer: unknown

  function flush() {
    timer = undefined
    const roots = everything ? 'all' : queryRootsForAreas(areas)
    areas.clear()
    everything = false
    if (roots === 'all')
      options.reloadAll()
    else
      for (const root of roots) options.reload(root)
  }

  function schedule() {
    timer ??= setTimer(flush, delayMs)
  }

  return {
    notify(changed) {
      let any = false
      for (const area of changed) {
        areas.add(area)
        any = true
      }
      if (any)
        schedule()
    },
    catchUp() {
      everything = true
      schedule()
    },
    dispose() {
      if (timer !== undefined)
        clearTimer(timer)
      timer = undefined
      areas.clear()
      everything = false
    },
  }
}
