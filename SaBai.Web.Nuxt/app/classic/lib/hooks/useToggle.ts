import { ref, type Ref } from "vue";

/**
 * Composable to toggle of the value of a state between true and false.
 *
 *   useToggle(initialState: boolean): [val: Ref<boolean>, toggleVal: () => void, setVal: (next: boolean | ((previous: boolean) => boolean)) => void]
 *
 * @param {boolean} initialState - the initial value of the state
 * @returns The `useToggle` function returns an array containing three elements: [val, toggleVal, setVal]
 * 1. val - the value of the state (a ref)
 * 2. toggleVal - nullary function that toggles the state
 * 3. setVal - set the state to the value.
 */
export function useToggle(
  initialState: boolean,
): [
  Ref<boolean>,
  () => void,
  (next: boolean | ((previous: boolean) => boolean)) => void,
] {
  const val = ref(initialState);
  const setVal = (next: boolean | ((previous: boolean) => boolean)) => {
    val.value = typeof next === "function" ? next(val.value) : next;
  };
  const toggleVal = () => setVal((prev) => !prev);
  return [val, toggleVal, setVal];
}
