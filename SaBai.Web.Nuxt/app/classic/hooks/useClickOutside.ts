import { onMounted, onUnmounted, ref, type Ref } from "vue";

/**
 * Calls `handler` when a `mousedown` happens outside the element the returned
 * ref is attached to.
 *
 *   useClickOutside<T extends HTMLElement>(handler: () => void): Ref<T | null>
 *
 * Attach the returned ref in the template: `const dropdownRef =
 * useClickOutside<HTMLDivElement>(() => ...)`, then `<div ref="dropdownRef">`.
 */
export function useClickOutside<T extends HTMLElement>(handler: () => void) {
  const elementRef = ref<T | null>(null) as Ref<T | null>;

  const handleClickOutside = (event: MouseEvent) => {
    if (elementRef.value && !elementRef.value.contains(event.target as Node)) {
      handler();
    }
  };

  onMounted(() => {
    document.addEventListener("mousedown", handleClickOutside);
  });
  onUnmounted(() => {
    document.removeEventListener("mousedown", handleClickOutside);
  });

  return elementRef;
}
