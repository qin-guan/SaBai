import {
  defineComponent,
  inject,
  markRaw,
  provide,
  type PropType,
} from "vue";
import { FORM_CONTEXT_KEY } from "./internal";
import type { FieldValues, UseFormReturn } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The members of what `useForm` returns, i.e. what `{...methods}` spreads in React. */
const METHOD_KEYS = [
  "watch",
  "getValues",
  "getErrors",
  "getFieldState",
  "setError",
  "clearErrors",
  "setValue",
  "setValues",
  "trigger",
  "formState",
  "resetField",
  "reset",
  "resetDefaultValues",
  "handleSubmit",
  "unregister",
  "control",
  "register",
  "setFocus",
  "subscribe",
] as const;

type MethodKey = (typeof METHOD_KEYS)[number];

const anyProp = { type: null as unknown as PropType<any>, default: undefined };

/**
 * Makes a form available to `useFormContext()` in everything it wraps.
 *
 * React: `<FormProvider {...methods}>`. Vue: `<FormProvider v-bind="methods">`
 * (`<FormProvider :methods="methods">` works too). It renders its default slot
 * and nothing else.
 */
export const FormProvider = defineComponent({
  name: "FormProvider",
  inheritAttrs: false,
  props: {
    /** Alternative to spreading: the whole object `useForm` returned. */
    methods: {
      type: Object as PropType<UseFormReturn<any, any, any>>,
      default: undefined,
    },
    ...(Object.fromEntries(METHOD_KEYS.map((key) => [key, anyProp])) as Record<
      MethodKey,
      typeof anyProp
    >),
  },
  setup(props, { slots }) {
    // Getters, so the context follows the props if another form is passed.
    const context = {} as Record<MethodKey, unknown>;
    for (const key of METHOD_KEYS) {
      Object.defineProperty(context, key, {
        enumerable: true,
        get: () => (props.methods ? props.methods[key] : props[key]),
      });
    }
    provide(
      FORM_CONTEXT_KEY,
      markRaw(context) as unknown as UseFormReturn<any, any, any>,
    );
    return () => slots.default?.();
  },
});

/**
 * The form of the nearest `<FormProvider>`; `null` outside one, as in
 * react-hook-form (the type says non-null there too).
 */
export function useFormContext<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  TTransformedValues = TFieldValues,
>(): UseFormReturn<TFieldValues, TContext, TTransformedValues> {
  return inject(FORM_CONTEXT_KEY, null) as unknown as UseFormReturn<
    TFieldValues,
    TContext,
    TTransformedValues
  >;
}
