/**
 * Installs a waiting app update by itself, after a countdown, when nobody is
 * in the middle of something (see utils/pwaAutoUpdate.ts), in every layout
 * and both designs.
 */
export default defineNuxtPlugin(() => {
  // Catch-all for forms that don't report themselves (utils/pendingWork.ts).
  const noteEdit = (event: Event) => {
    if (isFormEdit(event.target))
      markPageEdited()
  }
  document.addEventListener('input', noteEdit, { capture: true, passive: true })
  document.addEventListener('change', noteEdit, { capture: true, passive: true })
  useRouter().afterEach((to, from) => {
    if (to.path !== from.path)
      clearPageEdited()
  })

  usePwaUpdate().startAutoUpdate()
})
