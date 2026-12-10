import type { ComputedRef, MaybeRefOrGetter } from 'vue'
import { computed, shallowRef, toValue, watch } from 'vue'

const NOT_YET = Symbol('not settled yet')

/**
 * Whether to show a loading state in place of what a query feeds: only until
 * it has settled once (for the current `key`), never again on a refetch.
 *
 * A query's `isLoading` is not "first load only". When the query has no data
 * (a lookup that failed, or found nothing), every refetch puts it back to
 * loading for a moment: a live refresh, a reconnect, the outbox finishing a
 * sync. Swapping a form out on that flag unmounts it, losing an open dialog,
 * focus, a guided test in progress, and in forms without a draft the input.
 *
 *   const { data, isLoading } = useVisitEyesight(() => props.visitId)
 *   const showLoading = useFirstLoad(isLoading)
 *   // template: <StateMessage v-if="showLoading" … /> <form v-else …>
 *
 * Pass `key` when the same component switches between records without being
 * remounted (a query key built from a prop): a new key loads (and shows) anew.
 */
export function useFirstLoad(
  isLoading: MaybeRefOrGetter<boolean>,
  key: MaybeRefOrGetter<unknown> = undefined,
): ComputedRef<boolean> {
  /**
   * The key the query last settled for. Recorded when loading ends (not when the
   * key changes: the query notices a new key a moment later, and must still show
   * that first load).
   */
  const settledFor = shallowRef<unknown>(toValue(isLoading) ? NOT_YET : toValue(key))
  watch(() => toValue(isLoading), (loading) => {
    if (!loading)
      settledFor.value = toValue(key)
  }, { flush: 'sync' })
  return computed(() => toValue(isLoading) && settledFor.value !== toValue(key))
}
