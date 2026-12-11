/**
 * What the app knows about unsaved work on screen, for decisions that would
 * throw it away (the automatic PWA update reloads the page).
 *
 * Forms report themselves with `trackPendingWork` (`useUnsavedChangesGuard`
 * and `useFormDraft` do it for the forms that use them). As a catch-all for
 * everything else, including the classic design's forms, `markPageEdited`
 * records that someone typed into or changed a field on this page; the mark
 * is dropped when they move to another page.
 */
const sources = new Set<() => boolean>()
let pageEdited = false

/** Registers a check that is true while its form holds unsaved input. Returns the unregister function. */
export function trackPendingWork(isPending: () => boolean): () => void {
  sources.add(isPending)
  return () => {
    sources.delete(isPending)
  }
}

/** A field on the current page was edited (see `isFormEdit`). */
export function markPageEdited() {
  pageEdited = true
}

/** The person moved to another page: its fields are gone. */
export function clearPageEdited() {
  pageEdited = false
}

/** True when the event target is a field whose edit means "a form is being filled in" (search boxes are not). */
export function isFormEdit(target: EventTarget | null | undefined): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element))
    return false
  const field = target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
  if (!field)
    return false
  if (field.matches('input[type="search"], [role="searchbox"], [role="combobox"], [data-slot="command-input"]'))
    return false
  return !field.closest('[role="search"]')
}

/** True while a modal dialog is open: its content (a step-by-step guide, a confirmation) would be lost. */
export function isDialogOpen(): boolean {
  if (typeof document === 'undefined')
    return false
  return !!document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]')
}

/** True while anything on screen would be lost or interrupted by a reload. */
export function hasPendingWork(): boolean {
  if (pageEdited || isDialogOpen())
    return true
  for (const isPending of sources) {
    if (isPending())
      return true
  }
  return false
}
