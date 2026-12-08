import {
  defineComponent,
  onBeforeUnmount,
  onMounted,
  watch,
  type ComponentPublicInstance,
  type PropType,
  type SlotsType,
} from "vue";
import {
  EVENTS,
  cloneObject,
  get,
  getEventValue,
  getNullAncestorValue,
  isBoolean,
  isFunction,
  isNameInFieldArray,
  isUndefined,
  set,
  type CoreControl,
  type CoreRegisterReturn,
} from "./core";
import { resolveControl, trackRootRender } from "./internal";
import { useFormState } from "./useFormState";
import { watchField } from "./useWatch";
import type {
  Control,
  ControllerFieldState,
  FieldValues,
  UseControllerProps,
  UseControllerReturn,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The Vue counterpart of react-hook-form's `useController`, for a field whose
 * input is controlled (custom widgets, button groups, a `<select>` driven by
 * `:value`). `props` is read lazily, so pass the component's reactive props
 * object (or any object with getters) when `name`, `rules` or `disabled` can
 * change.
 *
 * It returns `{ field, fieldState, formState, render }`. Call `render()` at the
 * start of every render of the component that shows the field: React's
 * `useController` registers the field on each render (that is how the field
 * comes back after `reset()` and picks up new `rules`). `<Controller>` does it
 * for you; prefer it.
 */
export function useController<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
>(
  props: UseControllerProps<TFieldValues, TName>,
): UseControllerReturn<TFieldValues, TName> & { render: () => void } {
  const control: CoreControl = resolveControl(props.control, "useController");
  const nameOf = () => props.name as string;

  const resolveDefaultValue = () => {
    const name = nameOf();
    const resolved = get(
      control._formValues,
      name,
      get(control._defaultValues, name, props.defaultValue),
    );
    return isUndefined(resolved) ? getNullAncestorValue(control, name) : resolved;
  };

  const value = watchField(control, {
    name: nameOf,
    defaultValue: resolveDefaultValue,
    exact: props.exact ?? true,
  });
  const formState = useFormState<TFieldValues>({
    control: control as Control<TFieldValues>,
    name: nameOf,
    exact: props.exact ?? true,
  });

  const disabledOption = () =>
    isBoolean(props.disabled) ? { disabled: props.disabled } : {};

  let registerProps: CoreRegisterReturn;
  /** React evaluates this `control.register(...)` on every render. */
  const render = () => {
    trackRootRender(control);
    const registered = control.register(nameOf(), {
      ...props.rules,
      value: value.value,
      ...disabledOption(),
    });
    registerProps ??= registered;
  };
  // React's first render.
  render();

  const fieldState = Object.defineProperties({} as ControllerFieldState, {
    invalid: {
      enumerable: true,
      get: () => !!get(formState.errors, nameOf()),
    },
    isDirty: {
      enumerable: true,
      get: () => !!get(formState.dirtyFields, nameOf()),
    },
    isTouched: {
      enumerable: true,
      get: () => !!get(formState.touchedFields, nameOf()),
    },
    isValidating: {
      enumerable: true,
      get: () => !!get(formState.validatingFields, nameOf()),
    },
    error: {
      enumerable: true,
      get: () => get(formState.errors, nameOf()),
    },
  });

  const onChange = (event: unknown) => {
    const name = nameOf();
    const eventValue = getEventValue(event);
    if (!get(control._fields, name)) {
      registerProps = control.register(name, {
        ...props.rules,
        value: eventValue,
      });
    }
    return registerProps.onChange({
      target: {
        value: getEventValue(event),
        name,
      },
      type: EVENTS.CHANGE,
    });
  };

  const onBlur = () => {
    const name = nameOf();
    const current = get(control._formValues, name);
    if (!get(control._fields, name)) {
      registerProps = control.register(name, {
        ...props.rules,
        value: current,
      });
    }
    return registerProps.onBlur({
      target: {
        value: current,
        name,
      },
      type: EVENTS.BLUR,
    });
  };

  // What the engine focuses on a validation error (`shouldFocusError`).
  let proxyRef: Record<string, (...args: any[]) => unknown> | null = null;
  const ref = (instance: Element | ComponentPublicInstance | null) => {
    const element = (
      instance && "$el" in instance ? instance.$el : instance
    ) as any;
    if (element) {
      proxyRef = {
        focus: () => isFunction(element.focus) && element.focus(),
        select: () => isFunction(element.select) && element.select(),
        setCustomValidity: (message: string) =>
          isFunction(element.setCustomValidity) &&
          element.setCustomValidity(message),
        reportValidity: () =>
          isFunction(element.reportValidity) && element.reportValidity(),
      };
    }
    const field = get(control._fields, nameOf());
    if (field && field._f && element) {
      field._f.ref = proxyRef;
      field._f._c = true;
    }
  };

  const field = Object.defineProperties({} as Record<string, unknown>, {
    name: { enumerable: true, get: nameOf },
    value: { enumerable: true, get: () => value.value },
    onChange: { enumerable: true, value: onChange },
    onBlur: { enumerable: true, value: onBlur },
    ref: { enumerable: true, value: ref },
    disabled: {
      // React only adds the key when it is set; `undefined` binds to nothing.
      enumerable: true,
      get: () =>
        isBoolean(props.disabled) || formState.disabled
          ? formState.disabled || props.disabled
          : undefined,
    },
  }) as UseControllerReturn<TFieldValues, TName>["field"];

  // --- React: useEffect(..., [name, control, isArrayField, shouldUnregister]) --

  const updateMounted = (name: string, mounted: boolean) => {
    const current = get(control._fields, name);
    if (current && current._f) {
      current._f.mount = mounted;
      current._f._c = mounted;
    }
  };

  let effectState: { isArrayField: boolean; shouldUnregisterField: boolean } = {
    isArrayField: false,
    shouldUnregisterField: false,
  };
  const effect = () => {
    const name = nameOf();
    const isArrayField = isNameInFieldArray(control._names.array, name);
    const shouldUnregisterField =
      control._options.shouldUnregister || props.shouldUnregister;
    effectState = {
      isArrayField,
      shouldUnregisterField: !!shouldUnregisterField,
    };
    registerProps = control.register(name, {
      ...props.rules,
      ...disabledOption(),
    });
    updateMounted(name, true);
    if (shouldUnregisterField) {
      const fieldValue = cloneObject(
        get(
          props.shouldUnregister
            ? control._defaultValues
            : control._options.values || control._defaultValues,
          name,
          get(control._options.defaultValues, name, props.defaultValue),
        ),
      );
      set(control._defaultValues, name, fieldValue);
      if (isUndefined(get(control._formValues, name))) {
        set(control._formValues, name, fieldValue);
      }
    }
    if (!isArrayField) {
      control.register(name, {
        ...props.rules,
        ...disabledOption(),
      });
    }
    if (proxyRef) {
      const current = get(control._fields, name);
      if (current && current._f) {
        current._f.ref = proxyRef;
      }
    }
  };
  const cleanup = (name: string) => {
    const { isArrayField, shouldUnregisterField } = effectState;
    if (
      isArrayField
        ? shouldUnregisterField && !control._state.action
        : shouldUnregisterField
    ) {
      control.unregister(name);
    } else {
      updateMounted(name, false);
    }
  };
  const disabledEffect = () =>
    control._setDisabledField({ disabled: props.disabled, name: nameOf() });

  let mounted = false;
  onMounted(() => {
    mounted = true;
    effect();
    disabledEffect();
  });
  // React runs every cleanup of a commit before any effect: when rows of a
  // field array shift, each Controller lets go of its old name first (now)
  // and takes the new one once the DOM is patched.
  watch(
    nameOf,
    (_name, previous) => {
      if (mounted) {
        cleanup(previous);
      }
    },
    { flush: "sync" },
  );
  watch(
    () => [nameOf(), props.shouldUnregister] as const,
    () => {
      if (mounted) {
        effect();
      }
    },
    { flush: "post" },
  );
  watch(
    () => [props.disabled, nameOf()] as const,
    () => {
      if (mounted) {
        disabledEffect();
      }
    },
    { flush: "post" },
  );
  onBeforeUnmount(() => {
    if (mounted) {
      cleanup(nameOf());
    }
  });

  return { field, fieldState, formState, render };
}

/**
 * `react-hook-form`'s `<Controller>`: the render prop is the default slot.
 *
 * ```vue
 * <Controller :name="name" :control="control" default-value="" :rules="{ required: 'Missing!' }"
 *             v-slot="{ field, fieldState }">
 *   <select :ref="field.ref" :value="field.value ?? ''"
 *           @change="field.onChange(($event.target as HTMLSelectElement).value)" @blur="field.onBlur">
 *     ...
 *   </select>
 * </Controller>
 * ```
 *
 * `control` is optional inside a `<FormProvider>`. `field.onChange` takes the
 * new value (or a native event), `field.value` is the current value, and
 * `field.ref` goes on the element to focus when the field is invalid.
 */
export const Controller = defineComponent({
  name: "Controller",
  inheritAttrs: false,
  props: {
    name: { type: String, required: true },
    control: {
      type: Object as PropType<Control<any, any, any>>,
      default: undefined,
    },
    defaultValue: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      type: null as unknown as PropType<any>,
      default: undefined,
    },
    rules: {
      type: Object as PropType<UseControllerProps["rules"]>,
      default: undefined,
    },
    shouldUnregister: { type: Boolean, default: undefined },
    disabled: { type: Boolean, default: undefined },
    exact: { type: Boolean, default: undefined },
  },
  slots: Object as SlotsType<{
    default: UseControllerReturn<any, string>;
  }>,
  setup(props, { slots }) {
    const { field, fieldState, formState, render } = useController(
      props as UseControllerProps<any, string>,
    );
    return () => {
      render();
      return slots.default?.({
        // A fresh object per render, as React's memoized `field`.
        field: { ...field },
        fieldState,
        formState,
      });
    };
  },
});
