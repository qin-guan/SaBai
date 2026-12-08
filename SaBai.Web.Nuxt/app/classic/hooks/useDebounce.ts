import {
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from "vue";

/**
 * A copy of `value` that changes `delay` ms after `value` last changed.
 *
 *   useDebounce<T>(value: MaybeRefOrGetter<T>, delay: MaybeRefOrGetter<number>): Readonly<ShallowRef<T>>
 *
 * Starts as the current value. Like the React hook it compares by identity:
 * pass a ref/getter whose value is replaced, not mutated in place.
 */
export default function useDebounce<T>(
  value: MaybeRefOrGetter<T>,
  delay: MaybeRefOrGetter<number>,
): Readonly<ShallowRef<T>> {
  const debouncedValue = shallowRef(toValue(value)) as ShallowRef<T>;

  watch(
    [() => toValue(value), () => toValue(delay)] as const,
    ([current, currentDelay], _previous, onCleanup) => {
      const timeoutId = window.setTimeout(() => {
        debouncedValue.value = current;
      }, currentDelay);

      onCleanup(() => {
        window.clearTimeout(timeoutId);
      });
    },
    { immediate: true },
  );

  return debouncedValue;
}
