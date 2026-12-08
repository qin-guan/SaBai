import {
  getCurrentInstance,
  markRaw,
  onMounted,
  onScopeDispose,
  onUpdated,
  queuePostFlushCb,
  shallowRef,
  toValue,
  watch,
  type ComponentPublicInstance,
  type MaybeRefOrGetter,
} from "vue";
import {
  createFormControl,
  deepEqual,
  get,
  isFunction,
  type CoreRegisterReturn,
} from "./core";
import { setRootState } from "./internal";
import type {
  FieldValues,
  FormState,
  UseFormProps,
  UseFormRegisterReturn,
  UseFormReturn,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** react-hook-form resets these options to their default when a render no longer passes them. */
const RESET_OPTIONS: Record<string, unknown> = {
  mode: "onSubmit",
  reValidateMode: "onChange",
  shouldFocusError: true,
  resolver: undefined,
  criteriaMode: undefined,
  delayError: undefined,
  shouldUnregister: undefined,
  shouldUseNativeValidation: undefined,
  context: undefined,
  progressive: undefined,
  resetOptions: undefined,
};

type NativeField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isRadioOrCheckbox = (element: any) =>
  element.type === "radio" || element.type === "checkbox";

/** What an input currently holds, to tell a `change` that repeats an `input` apart. */
const domSnapshot = (element: any): string => {
  if (isRadioOrCheckbox(element)) {
    return String(element.checked);
  }
  if (element.type === "file") {
    return Array.from((element.files as FileList | null) ?? [])
      .map((file) => `${file.name}:${file.size}:${file.lastModified}`)
      .join("|");
  }
  if (element.type === "select-multiple") {
    return Array.from((element as HTMLSelectElement).selectedOptions)
      .map((option) => option.value)
      .join("\u0000");
  }
  return String(element.value);
};

/**
 * The Vue counterpart of react-hook-form's `useForm`, on the same engine.
 *
 * ```ts
 * const methods = useForm<Values>({ defaultValues, resolver: zodResolver(schema) });
 * const { register, handleSubmit, formState, reset, setValue, control } = methods;
 * ```
 *
 * In React the options are re-read on every render. Here, pass a getter (or a
 * ref) when they depend on props or state, which is always the case for
 * `values`:
 *
 * ```ts
 * const form = useForm<Fields>(() => ({ values: { id: props.item.id, name: props.item.name } }));
 * ```
 */
export function useForm<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  TTransformedValues = TFieldValues,
>(
  props: MaybeRefOrGetter<
    UseFormProps<TFieldValues, TContext, TTransformedValues> | undefined
  > = {},
): UseFormReturn<TFieldValues, TContext, TTransformedValues> {
  const readProps = (): Record<string, any> => toValue(props) ?? {};
  const isReactiveProps = isFunction(props) || (props as any)?.__v_isRef === true;

  const initialProps = readProps();
  // The engine holds DOM elements and plain objects it mutates in place: keep
  // Vue from ever wrapping it in a reactive proxy.
  const { formControl: _formControl, ...core } = createFormControl(initialProps);
  const control = markRaw(core.control);

  // --- options (React: assigned on every render) ---------------------------

  let hadDisabled = false;
  const syncOptions = (current: Record<string, any>) => {
    const previousOptions = control._options;
    const removedOptions: Record<string, unknown> = {};
    for (const key in RESET_OPTIONS) {
      if (key in previousOptions && !(key in current)) {
        removedOptions[key] = RESET_OPTIONS[key];
      }
    }
    if (hadDisabled && !current.disabled) {
      removedOptions.disabled = false;
    }
    control._options = {
      ...removedOptions,
      ...current,
      validate: current.validate,
    };
  };
  syncOptions(initialProps);

  // --- form state (React: useState + the root subscription) ----------------

  const snapshot = () => ({
    ...control._formState,
    defaultValues: control._defaultValues,
  });
  /**
   * Replaced exactly when react-hook-form would call `updateFormState`, i.e.
   * re-render the component that owns the form.
   */
  const state = shallowRef<Record<string, any>>(snapshot());
  setRootState(control, state);

  const formState = {} as FormState<TFieldValues>;
  for (const key of Object.keys(state.value)) {
    Object.defineProperty(formState, key, {
      enumerable: true,
      get: () => {
        // Reading a field subscribes the form to it, as react-hook-form's
        // formState proxy does.
        if (control._proxyFormState[key] !== "all") {
          control._proxyFormState[key] = "all";
        }
        return state.value[key];
      },
    });
  }
  markRaw(formState);

  const unsubscribe = control._subscribe({
    formState: control._proxyFormState,
    callback: () => {
      state.value = snapshot();
    },
    reRenderRoot: true,
  });

  // --- effects --------------------------------------------------------------

  let isMounted = false;
  let appliedValues: unknown;

  /** React: `useEffect(..., [control, props.values])`. */
  const applyValues = (current: Record<string, any>) => {
    if (current.values && !deepEqual(current.values, appliedValues)) {
      control._reset(current.values, {
        keepFieldsRef: true,
        ...control._options.resetOptions,
      });
      if (
        !(control._options.resetOptions && control._options.resetOptions.keepIsValid)
      ) {
        control._setValid();
      }
      appliedValues = current.values;
      state.value = { ...state.value };
    } else {
      control._resetDefaultValues();
    }
  };

  /** React: `useEffect(..., [control, formState.isDirty])`. */
  const syncIsDirty = () => {
    if (control._proxyFormState.isDirty) {
      const isDirty = control._getDirty();
      if (isDirty !== state.value.isDirty) {
        control._subjects.state.next({ isDirty });
      }
    }
  };

  /** React: the effect without dependencies, run after every render. */
  const afterRender = () => {
    if (!control._state.mount || (!isMounted && !readProps().values)) {
      control._setValid();
      control._state.mount = true;
    }
    isMounted = true;
    if (control._state.watch) {
      control._state.watch = false;
      control._subjects.state.next({ ...control._formState });
    }
    control._removeUnmounted();
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      const current = readProps();
      // React: the layout effect.
      state.value = { ...state.value, isReady: true };
      control._formState.isReady = true;
      control._subjects.state.next({ isReady: true });
      // React: the effects, in order.
      control._disableForm(current.disabled);
      hadDisabled = !!current.disabled;
      if (current.errors) {
        control._setErrors(current.errors);
        control._focusError();
      }
      if (current.shouldUnregister) {
        control._subjects.state.next({ values: control._getWatch() });
      }
      syncIsDirty();
      applyValues(current);
      afterRender();
    });
    onUpdated(afterRender);
    // A form "re-render" in React terms: run what follows it there.
    watch(
      state,
      () => {
        if (isMounted) {
          afterRender();
        }
      },
      { flush: "post" },
    );
    watch(
      () => state.value.isDirty,
      () => {
        if (isMounted) {
          syncIsDirty();
        }
      },
      { flush: "post" },
    );
    if (isReactiveProps) {
      watch(readProps, syncOptions, { flush: "sync" });
      watch(
        readProps,
        (current) => {
          if (!isMounted) {
            return;
          }
          control._disableForm(
            hadDisabled && !current.disabled ? false : current.disabled,
          );
          hadDisabled = !!current.disabled;
          applyValues(current);
        },
        { flush: "post" },
      );
    }
    onScopeDispose(unsubscribe);
  }

  // --- register -------------------------------------------------------------

  const pendingInput = new WeakMap<EventTarget, string>();

  /** The engine's handler; one serves every field (it reads `event.target.name`). */
  let engineOnChange: CoreRegisterReturn["onChange"] | undefined;

  /**
   * React's `onChange` fires once per user edit: on `input` for text fields,
   * on `change`/click for selects, checkboxes and radios. Natively both
   * `input` and `change` fire for one edit, so a `change` that only repeats the
   * `input` just handled is dropped.
   */
  const dispatchChange = (event: Event) => {
    const target = event.target as NativeField | null;
    if (!target) {
      return;
    }
    if (event.type === "input") {
      pendingInput.set(target, domSnapshot(target));
    } else {
      const handled = pendingInput.get(target);
      pendingInput.delete(target);
      if (handled !== undefined && handled === domSnapshot(target)) {
        return;
      }
    }
    void engineOnChange?.({
      // React's synthetic change event, as far as the engine reads it.
      type: "change",
      target,
      currentTarget: event.currentTarget,
      nativeEvent: event,
    });
  };
  const dispatchBlur = (event: Event) => {
    void engineOnChange?.(event);
  };

  const wrapRef = (name: string, registered: CoreRegisterReturn) => {
    let attached: Element | null = null;
    let detached = false;
    return (instance: Element | ComponentPublicInstance | null) => {
      const element = (
        instance && "$el" in instance ? instance.$el : instance
      ) as Element | null;
      if (element) {
        attached = element;
        detached = false;
        if (isRadioOrCheckbox(element) && !element.isConnected) {
          // Vue hands out refs before the element is in the document, React
          // after. The engine drops disconnected siblings of a radio/checkbox
          // group, so those attach once the patch is done.
          queuePostFlushCb(() => {
            if (!detached && attached === element) {
              registered.ref(element);
            }
          });
        } else {
          registered.ref(element);
        }
        return;
      }
      detached = true;
      const field = get(control._fields, name);
      const reference = field && field._f;
      if (reference && attached) {
        // Vue unmounts a removed row after it has re-used its name for the row
        // that moved up (React detaches first). The field then already belongs
        // to another live element and must stay mounted.
        const owner: unknown[] = reference.refs || [reference.ref];
        if (
          !owner.includes(attached) &&
          owner.some((ref: any) => ref && ref.isConnected)
        ) {
          return;
        }
      }
      registered.ref(null);
    };
  };

  const register = ((name: string, options: Record<string, any> = {}) => {
    // Called while rendering: render again when the form does (after
    // `reset()` the engine forgets its fields until they register again).
    void state.value;
    const registered = core.register(name, options);
    // One handler serves every field: it finds the field by `event.target.name`.
    engineOnChange = registered.onChange;
    const result: UseFormRegisterReturn = {
      name,
      onInput: dispatchChange,
      onChange: dispatchChange,
      onBlur: dispatchBlur,
      ref: wrapRef(name, registered),
    };
    if ("disabled" in registered) {
      result.disabled = registered.disabled;
    }
    return result;
  }) as UseFormReturn<TFieldValues, TContext, TTransformedValues>["register"];

  // --- reads that are reactive when rendering -------------------------------

  const watchValues = ((name?: unknown, defaultValue?: unknown) => {
    if (!isFunction(name)) {
      void state.value;
    }
    return core.watch(name, defaultValue);
  }) as UseFormReturn<TFieldValues>["watch"];

  const getValues = ((fieldNames?: unknown, config?: unknown) => {
    void state.value;
    return core.getValues(fieldNames, config);
  }) as UseFormReturn<TFieldValues>["getValues"];

  const getFieldState = (name: string, fieldFormState?: unknown) => {
    void state.value;
    return core.getFieldState(name, fieldFormState);
  };

  const getErrors = (name?: string | readonly string[]) => {
    void state.value;
    return core.getErrors(name);
  };

  return markRaw({
    control,
    formState,
    register,
    handleSubmit: core.handleSubmit,
    watch: watchValues,
    getValues,
    getErrors,
    getFieldState,
    setValue: core.setValue,
    setValues: core.setValues,
    setError: core.setError,
    clearErrors: core.clearErrors,
    trigger: core.trigger,
    reset: core.reset,
    resetField: core.resetField,
    resetDefaultValues: core.resetDefaultValues,
    unregister: core.unregister,
    setFocus: core.setFocus,
    subscribe: core.subscribe,
  }) as unknown as UseFormReturn<TFieldValues, TContext, TTransformedValues>;
}
