import {
  getCurrentInstance,
  markRaw,
  onMounted,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from "vue";
import { deepEqual, type CoreControl } from "./core";
import { resolveControl } from "./internal";
import type { Control, FieldValues, FormState } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Form state scoped to one field (or all), as react-hook-form's `useFormState`:
 * an object with the `formState` fields, each reactive when read in a template
 * or `computed`. `<Controller>` hands it to its slot.
 */
export function useFormState<TFieldValues extends FieldValues = FieldValues>(
  props: {
    control?: Control<TFieldValues, any, any>;
    name?: MaybeRefOrGetter<string | readonly string[] | undefined>;
    exact?: boolean;
  } = {},
): FormState<TFieldValues> {
  const control: CoreControl = resolveControl(props.control, "useFormState");
  const nameOf = () => toValue(props.name);

  const snapshot = () => ({
    ...control._formState,
    defaultValues: control._defaultValues,
  });
  const state = shallowRef<Record<string, any>>(snapshot());

  // The fields this consumer has read: only changes to those reach it.
  const localProxyFormState: Record<string, boolean> = {
    isDirty: false,
    isLoading: false,
    dirtyFields: false,
    touchedFields: false,
    validatingFields: false,
    isValidating: false,
    isValid: false,
    errors: false,
  };

  let unsubscribe = () => {};
  const subscribe = () => {
    unsubscribe = control._subscribe({
      name: nameOf(),
      formState: localProxyFormState,
      exact: props.exact,
      callback: (formState) => {
        state.value = {
          ...control._formState,
          ...formState,
          defaultValues: control._defaultValues,
        };
      },
    });
  };
  subscribe();

  watch(
    nameOf,
    (name, previous) => {
      if (!deepEqual(name, previous)) {
        unsubscribe();
        state.value = snapshot();
        subscribe();
      }
    },
    { flush: "sync" },
  );
  onScopeDispose(() => unsubscribe());

  if (getCurrentInstance()) {
    onMounted(() => {
      if (localProxyFormState.isValid) {
        void control._setValid(true);
      }
    });
  }

  const formState = {} as FormState<TFieldValues>;
  for (const key of Object.keys(state.value)) {
    Object.defineProperty(formState, key, {
      enumerable: true,
      get: () => {
        if (control._proxyFormState[key] !== "all") {
          control._proxyFormState[key] = true;
        }
        localProxyFormState[key] = true;
        return state.value[key];
      },
    });
  }
  return markRaw(formState);
}
