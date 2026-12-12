import type { InjectionKey, Ref } from 'vue'

/**
 * Whether the station form below is locked because its visit was abandoned.
 * Provided by <VisitFormLock> (around the form only, so a dialog elsewhere on
 * the page keeps working) and read by useSaveShortcut, as Ctrl/⌘+S would
 * otherwise still submit a form whose fields are disabled.
 */
export const visitFormLockKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('visitFormLock')

export function useVisitFormLocked() {
  return inject(visitFormLockKey, null)
}
