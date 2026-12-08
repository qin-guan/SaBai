import {
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from "vue";
import useDebounce from "./useDebounce";

/**
 * Composable that manages state with automatic debounced localStorage persistence.
 *
 *   useSaveOnWrite<T extends object>(
 *     name: string,
 *     initialValue: T,
 *     dependencies?: MaybeRefOrGetter<unknown[]>,   // default []
 *     debounceMs?: number,                          // default 1000
 *   ): [value: Readonly<ShallowRef<T>>, setValue: (next: T | ((previous: T) => T)) => void, clear: () => void]
 *
 * `value` is a shallow ref, as React state is: change it with `setValue` (a
 * new object or an updater function), never by mutating it in place.
 *
 * @param name Storage key name
 * @param initialValue Initial state value
 * @param dependencies Optional dependencies for unique storage keys
 * @param debounceMs Debounce delay in ms (default is 1000ms which is 1 second)
 * @returns [value, setValue, clear]
 */
export function useSaveOnWrite<T extends object>(
  name: string,
  initialValue: T,
  dependencies: MaybeRefOrGetter<unknown[]> = [],
  debounceMs = 1000,
): [
  Readonly<ShallowRef<T>>,
  (next: T | ((previous: T) => T)) => void,
  () => void,
] {
  /**
   * Builds a unique storage key by combining the base name with dependency values.
   *
   * @param name - The base storage key name
   * @param dependencies - Array of dependency values to include in the key
   * @returns The complete storage key string
   */
  function buildStorageKey(name: string, dependencies: unknown[]): string {
    return dependencies.length > 0
      ? `${name}_${dependencies.map((dep, index) => `dep${index + 1}=${dep}`).join("_")}`
      : name;
  }

  const storageKey = () => buildStorageKey(name, toValue(dependencies));

  const readInitial = (): T => {
    if (typeof window === "undefined") {
      return initialValue;
    }
    const key = storageKey();
    try {
      const stored = window.localStorage.getItem(key);
      return stored != null ? JSON.parse(stored) : initialValue;
    } catch (error) {
      console.warn(`Error reading localStorage key "${key}":`, error);
      return initialValue;
    }
  };

  const value = shallowRef(readInitial()) as ShallowRef<T>;
  const debouncedValue = useDebounce(value, debounceMs);

  const setValue = (next: T | ((previous: T) => T)) => {
    value.value =
      typeof next === "function"
        ? (next as (previous: T) => T)(value.value)
        : next;
  };

  const saveToStorage = () => {
    localStorage.setItem(storageKey(), JSON.stringify(debouncedValue.value));
  };

  watch(debouncedValue, saveToStorage, { immediate: true });

  /**
   * Clears the stored value from localStorage and resets the state to the initial value.
   */
  const clear = () => {
    localStorage.removeItem(storageKey());
    setValue(initialValue);
  };

  return [value, setValue, clear];
}
