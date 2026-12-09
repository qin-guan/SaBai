import type { DoneConsult } from '~/utils/doneConsults'

/** Consults saved on this device (see utils/doneConsults). */
export function useDoneConsults() {
  const list = useState<DoneConsult[]>('done-consults', () => [])
  // Read again by each screen that uses it: sign-out empties the storage without reloading the app.
  if (import.meta.client)
    list.value = parseDoneConsults(window.localStorage.getItem(DONE_CONSULTS_KEY))

  function remember(userId: string | null | undefined, patientId: string | null | undefined, visitId: string | null | undefined) {
    if (!userId || !patientId || !visitId)
      return
    list.value = addDoneConsult(list.value, String(userId), String(patientId), String(visitId))
    try {
      window.localStorage.setItem(DONE_CONSULTS_KEY, JSON.stringify(list.value))
    }
    catch {}
  }

  return { doneConsults: readonly(list), remember }
}
