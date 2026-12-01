import { computed, readonly, ref, toValue, watch, type MaybeRefOrGetter, type WatchSource } from "vue";

export interface IncrementalListOptions {
  /** Rows rendered at first and added each time the end of the list is reached. */
  pageSize?: number;
  /** Start over at the first page when any of these change (filters, search, view). */
  resetOn?: WatchSource | WatchSource[];
  /**
   * Names the list so Back to this page shows as many rows as before, and the
   * browser can put the scroll position back where it was.
   */
  key?: string;
}

/** Rows rendered at first, and added per step, when a list does not say otherwise. */
export const INCREMENTAL_PAGE_SIZE = 50;

/**
 * How far each list was expanded, per history entry (`key@position`). Kept in
 * memory: a reload starts from the first page again.
 */
const expandedLimits = new Map<string, number>();

/**
 * Renders a long list a page at a time. The whole list stays in memory (it
 * comes from the persisted query cache, so counts, filters and offline search
 * still see every row); only the first `limit` rows are put in the DOM, and
 * `showMore` adds the next page, typically from `<InfiniteListSentinel>` when
 * the end of the list scrolls into view.
 *
 * A refetch or an optimistic edit keeps the rows already shown; only a change
 * in `resetOn` goes back to the first page.
 */
export function useIncrementalList<T>(
  source: MaybeRefOrGetter<readonly T[] | null | undefined>,
  options: IncrementalListOptions = {},
) {
  const pageSize = Math.max(1, options.pageSize ?? INCREMENTAL_PAGE_SIZE);
  // Only a named list reads the router (and so needs to be set up in a component).
  const router = options.key ? useRouter() : undefined;
  const historyState = () =>
    router?.options.history.state as { position?: number; forward?: unknown } | undefined;

  /** This list in the current history entry. */
  const historyKey = () => {
    const position = historyState()?.position;
    return options.key && typeof position === "number" ? `${options.key}@${position}` : null;
  };
  // Restored only when the entry was reached with Back/Forward: it then
  // remembers where it went (`forward`), unlike a fresh navigation.
  const restored = (() => {
    const key = historyKey();
    return key && historyState()?.forward ? expandedLimits.get(key) : undefined;
  })();

  const limit = ref(Math.max(pageSize, restored ?? 0));
  const items = computed(() => toValue(source) ?? []);
  const total = computed(() => items.value.length);
  const visible = computed(() =>
    items.value.length > limit.value ? items.value.slice(0, limit.value) : items.value,
  );
  const shown = computed(() => visible.value.length);
  const hasMore = computed(() => total.value > limit.value);
  const remaining = computed(() => Math.max(0, total.value - limit.value));

  function showMore(count = pageSize) {
    if (hasMore.value) limit.value += count;
  }
  function showAll() {
    limit.value = Math.max(limit.value, total.value);
  }
  /** Makes sure the row at `index` is rendered (e.g. to focus it), rounding up to a whole page. */
  function reveal(index: number) {
    if (index >= limit.value) limit.value = Math.ceil((index + 1) / pageSize) * pageSize;
  }
  function reset() {
    limit.value = pageSize;
  }

  if (options.resetOn) watch(options.resetOn, reset, { deep: true });

  if (options.key) {
    // The position is read when the limit changes, while this page's entry is current.
    watch(limit, (value) => {
      const key = historyKey();
      if (!key) return;
      if (value > pageSize) expandedLimits.set(key, value);
      else expandedLimits.delete(key);
    });
  }

  return { visible, total, shown, hasMore, remaining, limit: readonly(limit), showMore, showAll, reveal, reset };
}
