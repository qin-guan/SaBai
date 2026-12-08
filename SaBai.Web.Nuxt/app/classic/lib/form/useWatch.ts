import {
  onScopeDispose,
  shallowReadonly,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";
import { deepEqual, generateWatchOutput, type CoreControl } from "./core";
import { resolveControl } from "./internal";
import type { Control, FieldValues, PathValue } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

type WatchName = string | readonly string[] | undefined;

/**
 * The engine-level `useWatch`, also used by `<Controller>`: `defaultValue` may
 * be a getter there because it follows the field name.
 */
export function watchField(
  control: CoreControl,
  options: {
    name: () => WatchName;
    defaultValue?: () => unknown;
    exact?: boolean;
    disabled?: boolean;
    compute?: (value: any) => unknown;
  },
): Readonly<Ref<any>> {
  const { name, exact, disabled, compute } = options;
  // React keeps the first `defaultValue` until the name changes.
  let defaultValue = options.defaultValue?.();

  const getInitialOutput = () => {
    const value = control._getWatch(name(), defaultValue);
    return compute ? compute(value) : value;
  };
  const getCurrentOutput = (values?: unknown) => {
    const formValues = generateWatchOutput(
      name(),
      control._names,
      values || control._formValues,
      false,
      defaultValue,
    );
    return compute ? compute(formValues) : formValues;
  };

  const value = shallowRef<unknown>(getInitialOutput());

  const refresh = (values?: unknown) => {
    if (disabled) {
      return;
    }
    const output = getCurrentOutput(values);
    if (!compute || !deepEqual(output, value.value)) {
      value.value = output;
    }
  };

  let unsubscribe = () => {};
  const subscribe = () => {
    unsubscribe = control._subscribe({
      name: name(),
      formState: { values: true },
      exact,
      callback: (formState) => refresh(formState.values),
    });
  };
  subscribe();

  // React returns the value of the new name on the very render that changes it.
  watch(
    name,
    (current, previous) => {
      if (!deepEqual(current, previous)) {
        defaultValue = options.defaultValue?.();
        unsubscribe();
        refresh();
        subscribe();
      }
    },
    { flush: "sync" },
  );
  onScopeDispose(() => unsubscribe());

  return shallowReadonly(value);
}

type UseWatchBase<TFieldValues extends FieldValues> = {
  /** Optional inside a `<FormProvider>`. */
  control?: Control<TFieldValues, any, any>;
  disabled?: boolean;
  exact?: boolean;
};

/**
 * Subscribes to field values, as react-hook-form's `useWatch`, and returns
 * them as a read-only ref (`.value` in script, unwrapped in templates):
 *
 * ```ts
 * const referredFor = useWatch({ control, name: "referredFor" });
 * const [a, b] = useWatch({ control, name: ["a", "b"] }).value;
 * const all = useWatch({ control });
 * ```
 *
 * Before the form is mounted it holds `defaultValues` (or `defaultValue`), then
 * follows every change of the field, `setValue` and `reset`. `name` may be a
 * ref or getter when it changes over time.
 */
export function useWatch<
  TFieldValues extends FieldValues = FieldValues,
>(props?: UseWatchBase<TFieldValues> & {
  name?: undefined;
  defaultValue?: unknown;
}): Readonly<Ref<TFieldValues>>;
export function useWatch<
  TFieldValues extends FieldValues = FieldValues,
  const TNames extends readonly string[] = readonly string[],
>(
  props: UseWatchBase<TFieldValues> & {
    name: TNames;
    defaultValue?: unknown;
  },
): Readonly<
  Ref<{ [K in keyof TNames]: PathValue<TFieldValues, TNames[K] & string> }>
>;
export function useWatch<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
>(
  props: UseWatchBase<TFieldValues> & {
    name: MaybeRefOrGetter<TName>;
    defaultValue?: PathValue<TFieldValues, TName>;
  },
): Readonly<Ref<PathValue<TFieldValues, TName>>>;
export function useWatch(
  props: UseWatchBase<any> & {
    name?: MaybeRefOrGetter<WatchName>;
    defaultValue?: unknown;
    compute?: (value: any) => unknown;
  } = {},
): Readonly<Ref<any>> {
  const control = resolveControl(props.control, "useWatch");
  return watchField(control, {
    name: () => toValue(props.name),
    defaultValue: () => props.defaultValue,
    exact: props.exact,
    disabled: props.disabled,
    compute: props.compute,
  });
}
