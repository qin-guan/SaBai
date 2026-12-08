/**
 * Keeps a `<select>` on `value`, as React does for a controlled select after
 * every render: the matching option is selected, or the first enabled one when
 * none matches. Call it from a function ref (Vue runs it after each patch of
 * the element and its options) and after a change the state did not follow.
 */
export function syncSelectValue(
  element: HTMLSelectElement | null,
  value: string,
) {
  if (!element) return;
  for (const option of element.options) {
    if (option.value === value) {
      if (!option.selected) option.selected = true;
      return;
    }
  }
  for (const option of element.options) {
    if (!option.disabled) {
      if (!option.selected) option.selected = true;
      return;
    }
  }
}
