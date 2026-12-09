import type { Component } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import {
  PhArrowUpRight,
  PhArrowsClockwise,
  PhChartBar,
  PhBell,
  PhBus,
  PhClockCounterClockwise,
  PhEyeglasses,
  PhFlask,
  PhGear,
  PhHeartbeat,
  PhHospital,
  PhMapPin,
  PhNewspaper,
  PhNotebook,
  PhPill,
  PhReceipt,
  PhScan,
  PhScanSmiley,
  PhStar,
  PhStethoscope,
  PhTag,
  PhTooth,
  PhTrash,
  PhUserCircle,
  PhUserGear,
  PhUsers,
} from '@phosphor-icons/vue'
import type { StationKey } from './journey'
import { isStationKey } from './journey'
import type { PatientLinkTarget } from './paths'
import { paths } from './paths'

export interface NavItem {
  /** The page's own name: its title, and what universal search lists. */
  name: string
  href: string
  icon: Component
  /** Extra words the universal search matches on. */
  keywords: string
  /** For station entries: the station filter this item opens. */
  station?: StationKey
  /** Only shown to users with the admin role. */
  adminOnly?: boolean
  /** The sidebar's label, where it differs from the page name (sentence case; shorter where the section gives the context). */
  navLabel?: string
  /** One line on what the page is for, shown on the Settings page. */
  description?: string
  /** Pages below this one, nested under it in the sidebar. */
  children?: NavItem[]
  /**
   * Other routes this sidebar entry stands for without listing them (tabs of
   * the same screen that keep their own URL): the entry shows as active there.
   */
  alsoActiveOn?: string[]
}

/** A labelled section of the sidebar. */
export interface NavGroup {
  label: string
  items: NavItem[]
}

/** What the sidebar shows for an item. */
export const navLabelOf = (item: NavItem) => item.navLabel ?? item.name

export const PATIENT_NAV_ITEMS: NavItem[] = [
  { name: 'Scan Face', href: paths.scanFace(), icon: PhScan, keywords: 'camera photo face match register new patient registration front desk visit start search find' },
  { name: 'Patients', navLabel: 'Patient list', href: paths.patient(), icon: PhUsers, keywords: 'patients patient list records demographics queue journey today' },
]

/**
 * Stations are not separate pages: each opens the one patient list filtered to
 * who that station is waiting for, so every station works the same way and a
 * patient's whole journey is visible from any of them.
 */
export const STATION_NAV_ITEMS: NavItem[] = [
  { name: 'Vitals', station: 'vitals', href: paths.patient('vitals'), icon: PhHeartbeat, keywords: 'bp blood pressure height weight bmi temperature heart rate pulse glucose hba1c hemocue urine growth chart' },
  { name: 'Vision', station: 'vision', href: paths.patient('vision'), icon: PhEyeglasses, keywords: 'eye eyesight glasses acuity pinhole astigmatism prescription' },
  { name: 'Consults', navLabel: 'Consult', station: 'consults', href: paths.patient('consults'), icon: PhStethoscope, keywords: 'consult doctor diagnosis plan history' },
  { name: 'Dental', station: 'dental', href: paths.patient('dental'), icon: PhTooth, keywords: 'teeth tooth dentist oral caries' },
]

/**
 * The patient list filtered to who is waiting for the pharmacy. Not in the
 * sidebar (Orders is the pharmacist's queue), but still a page: reachable from
 * universal search and the station cards.
 */
export const PHARMACY_STATION_PAGE: NavItem = { name: 'Pharmacy patients', station: 'pharmacy', href: paths.patient('pharmacy'), icon: PhUsers, keywords: 'pharmacy station waiting queue dispense medication prescriptions orders' }

/**
 * Brands and active ingredients belong to the Stock screen and keep their own
 * routes. The sidebar's Stock entry stands for all three; these two are listed
 * in universal search only.
 */
export const MEDICATION_PAGES: NavItem[] = [
  { name: 'Medication brands', navLabel: 'Brands', href: paths.medicationBrands(), icon: PhTag, keywords: 'brand medicine stock pharmacy' },
  { name: 'Medication active ingredients', navLabel: 'Active ingredients', href: paths.medicationActiveIngredients(), icon: PhFlask, keywords: 'ingredient unit fall below threshold low stock pharmacy' },
]

export const PHARMACY_NAV_ITEMS: NavItem[] = [
  { name: 'Medication stock', navLabel: 'Stock', href: paths.medicationStock(), icon: PhPill, keywords: 'medicine drugs pharmacy inventory split expiry', alsoActiveOn: MEDICATION_PAGES.map(page => page.href) },
  { name: 'Orders', href: paths.orders(), icon: PhNotebook, keywords: 'prescriptions pharmacy dispense queue medication' },
]

/** The referral list and the pages beside it. */
export const REFERRAL_NAV_ITEMS: NavItem[] = [
  { name: 'Referrals', navLabel: 'Referral list', href: paths.referrals(), icon: PhArrowUpRight, keywords: 'referrals hospital specialist outcome status follow-up tracking list' },
  { name: 'PN referral bills', navLabel: 'PN bills', href: paths.referralBills(), icon: PhReceipt, keywords: 'bills payment reimbursement money usd riels khr settle pn consolidation overview' },
]

/** Pages under Settings, in the order the sidebar and the Settings page list them. */
export const SETTINGS_PAGES: NavItem[] = [
  { name: 'Village codes', href: paths.settingsVillageCodes(), icon: PhMapPin, keywords: 'village code colour color location', description: 'Manage village codes.' },
  { name: 'Referral partners', href: paths.settingsReferralPartners(), icon: PhHospital, keywords: 'referral partner clinic hospital specialist', description: 'Partner clinics and hospitals that patients are referred to.' },
  { name: 'Referral runs', href: paths.settingsReferralRuns(), icon: PhBus, keywords: 'referral run bus trip schedule clinic day departure time', description: 'Add clinic days for referral runs, or close a run to new referrals.' },
  { name: 'Notifications', href: paths.settingsNotifications(), icon: PhBell, keywords: 'notifications broadcast push alerts announcements message send publish', description: 'Send a message to every staff device.' },
  { name: 'Staff users', href: paths.settingsUsers(), icon: PhUserGear, keywords: 'users staff accounts roles admin password lock two-factor 2fa', description: 'Add staff accounts and manage their roles, passwords and two-factor.', adminOnly: true },
  { name: 'Audit log', href: paths.settingsAuditLog(), icon: PhClockCounterClockwise, keywords: 'audit log history changes activity access viewed sign-in login trail', description: 'Who viewed or changed which record, and when staff signed in.', adminOnly: true },
  { name: 'App feedback', href: paths.settingsFeedback(), icon: PhStar, keywords: 'feedback rating ratings stars comments survey satisfaction easy hard', description: 'How easy staff found each main action, and what they said about it.', adminOnly: true },
  { name: 'Face index', href: paths.settingsFaceIndex(), icon: PhScanSmiley, keywords: 'face index reindex re-index recognition search qdrant enrol enroll photos import rebuild', description: 'Enrol stored patient photos in face search, for example after an import.', adminOnly: true },
  { name: 'Deleted patients', href: paths.settingsDeletedPatients(), icon: PhTrash, keywords: 'deleted patients trash restore undelete recover removed', description: 'Restore deleted patients.', adminOnly: true },
  { name: 'Sync', href: paths.settingsSync(), icon: PhArrowsClockwise, keywords: 'sync offline outbox conflicts download pending changes', description: 'Changes waiting on this device, conflicts and offline downloads.' },
]

export const MY_ACCOUNT_PAGE: NavItem = { name: 'My account', href: paths.account(), icon: PhUserCircle, keywords: 'profile password two-factor 2fa authenticator totp security', description: 'Change your password and set up two-factor authentication.' }

export const CHANGELOG_PAGE: NavItem = { name: 'Changelog', href: paths.changelog(), icon: PhNewspaper, keywords: 'changelog updates releases news whats new history recent changes', description: "Recent changes to Sa'Bai." }

/** Counts per day for each station, for the roles allowed to see them (the API decides). */
export const ANALYTICS_PAGE: NavItem = { name: 'Analytics', href: paths.analytics(), icon: PhChartBar, keywords: 'analytics statistics stats daily counts per day numbers patients seen stations vitals vision dental consults referrals diagnoses dispensed medication active ingredient usage most dispensed report csv export' }

export const ADMIN_NAV_ITEMS: NavItem[] = [
  ANALYTICS_PAGE,
  { name: 'Settings', href: paths.settings(), icon: PhGear, keywords: 'configuration admin', children: SETTINGS_PAGES },
]

/** The sidebar, top to bottom. */
export const NAV_GROUPS: NavGroup[] = [
  { label: 'Patients', items: PATIENT_NAV_ITEMS },
  { label: 'Stations', items: STATION_NAV_ITEMS },
  { label: 'Pharmacy', items: PHARMACY_NAV_ITEMS },
  { label: 'Referrals', items: REFERRAL_NAV_ITEMS },
  { label: 'Admin', items: ADMIN_NAV_ITEMS },
]

/** Every top-level sidebar entry, in sidebar order. */
export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap(group => group.items)

/** Pages that are not a top-level sidebar entry (nested under one, or not in the sidebar at all): all reachable from search. */
export const SUB_PAGES: NavItem[] = [
  PHARMACY_STATION_PAGE,
  ...MEDICATION_PAGES,
  ...SETTINGS_PAGES,
  MY_ACCOUNT_PAGE,
  CHANGELOG_PAGE,
]

/**
 * The station the user is working in: a station form's `patientLink` meta, or
 * the list's `?station=` filter. Undefined on the unfiltered list and
 * elsewhere.
 */
export function currentStation(route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'meta'>): StationKey | undefined {
  const meta = route.meta?.patientLink as PatientLinkTarget | undefined
  if (meta && meta !== 'patient')
    return meta
  const station = route.query?.station
  return route.path === paths.patient() && isStationKey(station) ? station : undefined
}

/**
 * Where opening a patient from search or face match should land: the current
 * station's form, or the patient record (pharmacy has no per-patient form).
 */
export function patientTargetFor(route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'meta'>): PatientLinkTarget {
  const station = currentStation(route)
  return station && station !== 'pharmacy' ? station : 'patient'
}

/**
 * Where pressing Escape navigates back to: the parent page in the breadcrumb
 * hierarchy (e.g. a patient record → the patient list, a station form → that
 * station's queue, a settings sub-page → Settings). Undefined on top-level
 * pages.
 */
export function logicalBackTarget(route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'meta'>): string | undefined {
  const meta = route.meta?.patientLink as PatientLinkTarget | undefined
  if (meta && meta !== 'patient')
    return paths.patient(meta)
  if (route.path.startsWith(`${paths.vitals()}/`))
    return paths.patient('vitals')
  if (route.path.startsWith(`${paths.vision()}/`))
    return paths.patient('vision')
  if (route.path.startsWith(`${paths.consults()}/`))
    return paths.patient('consults')
  if (route.path.startsWith(`${paths.dental()}/`))
    return paths.patient('dental')
  if (route.path.startsWith(`${paths.patient()}/`))
    return paths.patient()
  if (route.path.startsWith(`${paths.referrals()}/`))
    return paths.referrals()
  if (route.path === paths.patient() && isStationKey(route.query?.station))
    return paths.patient()
  if (route.path === paths.medicationBrands() || route.path === paths.medicationActiveIngredients())
    return paths.medicationStock()
  if (route.path.startsWith(`${paths.settings()}/`))
    return paths.settings()
  return undefined
}

/** Whether the route is the item's page, a page nested under it, or one it stands for (`alsoActiveOn`). */
export function isInNavSection(item: NavItem, route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'meta'>) {
  return isNavItemActive(item, route)
    || !!item.children?.some(child => isNavItemActive(child, route))
    || !!item.alsoActiveOn?.some(path => route.path === path || route.path.startsWith(`${path}/`))
}

export function isNavItemActive(item: NavItem, route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'meta'>) {
  const station = currentStation(route)
  if (item.station)
    return station === item.station
  if (item.href === paths.patient())
    return !station && (route.path === item.href || route.path.startsWith(`${item.href}/`))
  if (route.path === item.href)
    return true
  // A page below this one (a referral under the list), unless it is a sidebar entry or sub-page of its own.
  return route.path.startsWith(`${item.href}/`) && !OWN_PAGE_PATHS.has(route.path)
}

/** Paths of pages listed in their own right, so a parent path does not also claim them. */
const OWN_PAGE_PATHS = new Set([...ALL_NAV_ITEMS, ...SUB_PAGES].filter(item => !item.station).map(item => item.href))
