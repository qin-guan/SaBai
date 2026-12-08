import { inject, type InjectionKey, type ShallowRef } from "vue";
import type { CoreControl } from "./core";
import type { UseFormReturn } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** What `<FormProvider>` provides and `useFormContext()` reads. */
export const FORM_CONTEXT_KEY: InjectionKey<UseFormReturn<any, any, any>> =
  Symbol("classic-form-context");

/**
 * Per form: the ref `useForm` replaces whenever react-hook-form would re-render
 * the component that called `useForm` (and, with it, the whole form). Reading
 * it while rendering is how `register()`, `watch()`, `getValues()` and
 * `<Controller>` get called again at the moments they are in React.
 */
const rootStates = new WeakMap<CoreControl, ShallowRef<unknown>>();

export const setRootState = (control: CoreControl, state: ShallowRef<unknown>) =>
  rootStates.set(control, state);

/** Makes the running render/computed depend on the form's re-renders. */
export const trackRootRender = (control: CoreControl) => {
  const state = rootStates.get(control);
  if (state) {
    void state.value;
  }
};

/** The `control` passed explicitly, else the one of the enclosing `<FormProvider>`. */
export const resolveControl = (
  control: CoreControl | undefined,
  hook: string,
): CoreControl => {
  if (control) {
    return control;
  }
  const context = inject(FORM_CONTEXT_KEY, null);
  if (!context) {
    throw new Error(
      `${hook}: pass \`control\` or call it inside a <FormProvider>.`,
    );
  }
  return context.control;
};
