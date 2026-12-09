import type { RecentConsult, RecentConsultAction } from '~/utils/recentConsults'

/** Consults recently opened or saved on this device (see utils/recentConsults). */
export function useRecentConsults() {
  const list = useState<RecentConsult[]>('recent-consults', () => [])
  // Read again by each screen that uses it: sign-out empties the storage without reloading the app.
  if (import.meta.client)
    list.value = parseRecentConsults(window.localStorage.getItem(RECENT_CONSULTS_KEY))

  function remember(patientId: string | null | undefined, visitId: string | null | undefined, action: RecentConsultAction) {
    if (!patientId || !visitId)
      return
    list.value = touchRecentConsult(list.value, String(patientId), String(visitId), action)
    try {
      window.localStorage.setItem(RECENT_CONSULTS_KEY, JSON.stringify(list.value))
    }
    catch {}
  }

  return { recentConsults: readonly(list), remember }
}
