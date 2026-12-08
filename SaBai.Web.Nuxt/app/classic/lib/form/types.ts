/**
 * The types SaBai.Web imports from react-hook-form, with the same names. They
 * are a little more lenient than react-hook-form's: any string is accepted as
 * a field name (the value type is inferred when the name is a known path and is
 * `any` otherwise), so ported code type-checks without casts.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import type { ComponentPublicInstance } from "vue";
import type { CoreControl } from "./core";

export type FieldValues = Record<string, any>;

type Primitive = null | undefined | string | number | boolean | symbol | bigint;
type BrowserNativeObject = Date | FileList | File | Blob;
type IsAny<T> = 0 extends 1 & T ? true : false;
type IsTuple<T extends ReadonlyArray<any>> = number extends T["length"]
  ? false
  : true;
type TupleKeys<T extends ReadonlyArray<any>> = Exclude<keyof T, keyof any[]>;

type PathImpl<K extends string | number, V> =
  IsAny<V> extends true
    ? `${K}` | `${K}.${string}`
    : V extends Primitive | BrowserNativeObject
      ? `${K}`
      : `${K}` | `${K}.${Path<V>}`;

/** Every dot path into `T` (`"a"`, `"a.b"`, `"list.0.name"`). */
export type Path<T> =
  IsAny<T> extends true
    ? string
    : T extends ReadonlyArray<infer V>
      ? IsTuple<T> extends true
        ? {
            [K in TupleKeys<T>]-?: PathImpl<K & string, T[K]>;
          }[TupleKeys<T>]
        : PathImpl<number, V>
      : {
          [K in keyof T]-?: PathImpl<K & string, T[K]>;
        }[keyof T];

export type FieldPath<TFieldValues extends FieldValues> = Path<TFieldValues>;

/** The value at path `P` of `T`; `any` when `P` is not a known path. */
export type PathValue<T, P extends string> =
  IsAny<T> extends true
    ? any
    : T extends any
      ? P extends `${infer K}.${infer R}`
        ? K extends keyof T
          ? PathValue<T[K], R>
          : K extends `${number}`
            ? T extends ReadonlyArray<infer V>
              ? PathValue<V, R>
              : any
            : any
        : P extends keyof T
          ? T[P]
          : P extends `${number}`
            ? T extends ReadonlyArray<infer V>
              ? V
              : any
            : any
      : never;

export type FieldPathValue<
  TFieldValues extends FieldValues,
  TFieldPath extends string,
> = PathValue<TFieldValues, TFieldPath>;

export type DeepPartial<T> = T extends BrowserNativeObject
  ? T
  : { [K in keyof T]?: DeepPartial<T[K]> };

export type DefaultValues<TFieldValues> = DeepPartial<TFieldValues>;

export type Mode = "onBlur" | "onChange" | "onSubmit" | "onTouched" | "all";
export type ReValidateMode = "onBlur" | "onChange" | "onSubmit";
export type CriteriaMode = "firstError" | "all";

// --- errors ---------------------------------------------------------------

export type Message = string;
export type MultipleFieldErrors = Record<string, string | string[] | boolean>;

export type FieldError = {
  type: string;
  root?: FieldError;
  ref?: unknown;
  types?: MultipleFieldErrors;
  message?: Message;
};

export type ErrorOption = {
  message?: Message;
  type?: string;
  types?: MultipleFieldErrors;
};

type FieldErrorsOf<V> =
  IsAny<V> extends true
    ? any
    : V extends Primitive | BrowserNativeObject
      ? FieldError
      : V extends ReadonlyArray<infer U>
        ? Partial<FieldError> & (FieldErrorsOf<U> | undefined)[]
        : Partial<FieldError> & { [K in keyof V]?: FieldErrorsOf<V[K]> };

/**
 * Errors nested by field path: `errors.name`, `errors.diagnoses?.[0]?.details`,
 * each `{ type, message, ref }`.
 */
export type FieldErrors<TFieldValues extends FieldValues = FieldValues> = {
  [K in keyof TFieldValues]?: FieldErrorsOf<TFieldValues[K]>;
} & { root?: Record<string, FieldError> & FieldError };

// --- validation rules -----------------------------------------------------

export type ValidationValue = boolean | number | string | RegExp;
export type ValidationValueMessage<
  TValidationValue extends ValidationValue = ValidationValue,
> = {
  value: TValidationValue | undefined;
  message: Message;
};
export type ValidationRule<
  TValidationValue extends ValidationValue = ValidationValue,
> = TValidationValue | ValidationValueMessage<TValidationValue>;
export type ValidateResult = Message | Message[] | boolean | undefined;
export type Validate<TFieldValue = any, TFormValues = any> = (
  value: TFieldValue,
  formValues: TFormValues,
) => ValidateResult | Promise<ValidateResult>;

export type RegisterOptions<
  TFieldValues extends FieldValues = FieldValues,
  // Kept for signature compatibility with react-hook-form.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  TFieldName extends string = string,
> = Partial<{
  required: Message | ValidationRule<boolean>;
  min: ValidationRule<number | string>;
  max: ValidationRule<number | string>;
  maxLength: ValidationRule<number>;
  minLength: ValidationRule<number>;
  pattern: ValidationRule<RegExp>;
  validate: Validate<any, TFieldValues> | Record<string, Validate<any, TFieldValues>>;
  value: any;
  valueAsNumber: boolean;
  valueAsDate: boolean;
  setValueAs: (value: any) => any;
  shouldUnregister: boolean;
  onChange: (event: any) => void;
  onBlur: (event: any) => void;
  disabled: boolean;
  deps: string | string[];
}>;

// --- form state -----------------------------------------------------------

export type FormState<TFieldValues extends FieldValues = FieldValues> = {
  isDirty: boolean;
  isLoading: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  isSubmitting: boolean;
  isValidating: boolean;
  isValid: boolean;
  isReady: boolean;
  disabled: boolean;
  submitCount: number;
  defaultValues?: Readonly<DeepPartial<TFieldValues>>;
  dirtyFields: Record<string, any>;
  touchedFields: Record<string, any>;
  validatingFields: Record<string, any>;
  errors: FieldErrors<TFieldValues>;
};

export type ControllerFieldState = {
  invalid: boolean;
  isTouched: boolean;
  isDirty: boolean;
  isValidating: boolean;
  error?: FieldError;
};

// --- resolver -------------------------------------------------------------

export type ResolverOptions = {
  criteriaMode?: CriteriaMode;
  fields: Record<string, any>;
  names?: string[];
  shouldUseNativeValidation: boolean | undefined;
};

export type ResolverResult<TTransformedValues = any> =
  | { values: TTransformedValues; errors: Record<string, never> }
  | { values: Record<string, never>; errors: Record<string, any> };

export type Resolver<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  TTransformedValues = TFieldValues,
> = (
  values: TFieldValues,
  context: TContext | undefined,
  options: ResolverOptions,
) => Promise<ResolverResult<TTransformedValues>> | ResolverResult<TTransformedValues>;

// --- useForm --------------------------------------------------------------

export type KeepStateOptions = Partial<{
  keepDirtyValues: boolean;
  keepErrors: boolean;
  keepDirty: boolean;
  keepValues: boolean;
  keepDefaultValues: boolean;
  keepIsSubmitted: boolean;
  keepIsSubmitSuccessful: boolean;
  keepTouched: boolean;
  keepIsValidating: boolean;
  keepIsValid: boolean;
  keepSubmitCount: boolean;
  keepFieldsRef: boolean;
}>;

export type SetValueConfig = Partial<{
  shouldValidate: boolean;
  shouldDirty: boolean;
  shouldTouch: boolean;
}>;

export type TriggerConfig = Partial<{
  shouldFocus: boolean;
  shouldTouch: boolean;
}>;

export type UseFormProps<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  TTransformedValues = TFieldValues,
> = Partial<{
  mode: Mode;
  reValidateMode: ReValidateMode;
  defaultValues: DefaultValues<TFieldValues>;
  /** Reactive values: the form resets to them whenever they change (deeply). */
  values: TFieldValues;
  errors: FieldErrors<TFieldValues>;
  resetOptions: KeepStateOptions;
  // Typed loosely on purpose: a zod schema's input type rarely matches the
  // declared form type exactly.
  resolver: Resolver<any, any, any>;
  context: TContext;
  shouldFocusError: boolean;
  shouldUnregister: boolean;
  criteriaMode: CriteriaMode;
  disabled: boolean;
}>;

export type SubmitHandler<TFieldValues = FieldValues> = (
  data: TFieldValues,
  event?: Event,
) => unknown | Promise<unknown>;

export type SubmitErrorHandler<TFieldValues extends FieldValues = FieldValues> =
  (errors: FieldErrors<TFieldValues>, event?: Event) => unknown | Promise<unknown>;

/**
 * What `register()` returns: bind it with `v-bind` on a native
 * `<input>`/`<select>`/`<textarea>`.
 */
export type UseFormRegisterReturn<TFieldName extends string = string> = {
  name: TFieldName;
  /** React's `onChange` on text inputs fires on every keystroke: `input` here. */
  onInput: (event: Event) => void;
  onChange: (event: Event) => void;
  onBlur: (event: Event) => void;
  ref: (instance: Element | ComponentPublicInstance | null) => void;
  disabled?: boolean;
};

export type RefCallBack = (
  instance: Element | ComponentPublicInstance | null,
) => void;

/** Marker for the form a control belongs to (the engine itself is untyped). */
export type Control<
  TFieldValues extends FieldValues = FieldValues,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  TContext = any,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  TTransformedValues = TFieldValues,
> = CoreControl & { readonly __fieldValues?: TFieldValues };

export type WatchObserver<TFieldValues extends FieldValues> = (
  values: DeepPartial<TFieldValues>,
  info: { name?: string; type?: string; values?: unknown },
) => void;

export type UseFormWatch<TFieldValues extends FieldValues> = {
  (): TFieldValues;
  <const TNames extends readonly string[]>(
    names: TNames,
    defaultValue?: unknown,
  ): { [K in keyof TNames]: PathValue<TFieldValues, TNames[K] & string> };
  <TName extends string>(
    name: TName,
    defaultValue?: PathValue<TFieldValues, TName>,
  ): PathValue<TFieldValues, TName>;
  (
    callback: WatchObserver<TFieldValues>,
    defaultValues?: DeepPartial<TFieldValues>,
  ): { unsubscribe: () => void };
};

export type UseFormGetValues<TFieldValues extends FieldValues> = {
  (): TFieldValues;
  <const TNames extends readonly string[]>(
    names: TNames,
  ): { [K in keyof TNames]: PathValue<TFieldValues, TNames[K] & string> };
  <TName extends string>(name: TName): PathValue<TFieldValues, TName>;
};

export type UseFormSubscribe<TFieldValues extends FieldValues> = (payload: {
  name?: string | readonly string[];
  formState?: Partial<
    Record<
      | "values"
      | "isDirty"
      | "dirtyFields"
      | "touchedFields"
      | "isValidating"
      | "validatingFields"
      | "isValid"
      | "errors",
      boolean
    >
  >;
  exact?: boolean;
  callback: (
    data: Partial<FormState<TFieldValues>> & {
      values: TFieldValues;
      name?: string;
      type?: string;
    },
  ) => void;
}) => () => void;

export type UseFormReturn<
  TFieldValues extends FieldValues = FieldValues,
  TContext = any,
  TTransformedValues = TFieldValues,
> = {
  /**
   * `v-bind="register('name', options)"` on a native element. Call it in the
   * template (or a `computed`), not once in `<script setup>`.
   */
  register: <TName extends string>(
    name: TName,
    options?: RegisterOptions<TFieldValues, TName>,
  ) => UseFormRegisterReturn<TName>;
  /**
   * Returns the submit handler: `@submit="handleSubmit(onSubmit)($event)"` or
   * `const submit = handleSubmit(onSubmit)` + `@submit="submit"`.
   */
  handleSubmit: (
    onValid: SubmitHandler<TTransformedValues>,
    onInvalid?: SubmitErrorHandler<TFieldValues>,
  ) => (event?: unknown) => Promise<void>;
  /** Same fields as react-hook-form's; read them in templates or `computed`. */
  formState: FormState<TFieldValues>;
  /** Current value(s); reactive when called in a template or `computed`. */
  watch: UseFormWatch<TFieldValues>;
  /** Current value(s); also re-read when the form re-renders in React terms. */
  getValues: UseFormGetValues<TFieldValues>;
  getErrors: (name?: string | readonly string[]) => any;
  getFieldState: (name: string, formState?: unknown) => ControllerFieldState;
  setValue: <TName extends string>(
    name: TName,
    value: PathValue<TFieldValues, TName>,
    options?: SetValueConfig,
  ) => void;
  setValues: (
    values:
      | Partial<TFieldValues>
      | ((values: TFieldValues) => Partial<TFieldValues>),
    options?: SetValueConfig,
  ) => void;
  setError: (
    name: string,
    error: ErrorOption,
    options?: { shouldFocus: boolean },
  ) => void;
  clearErrors: (name?: string | readonly string[]) => void;
  trigger: (
    name?: string | readonly string[],
    options?: TriggerConfig,
  ) => Promise<boolean>;
  reset: (
    values?:
      | DefaultValues<TFieldValues>
      | TFieldValues
      | ((values: TFieldValues) => TFieldValues),
    keepStateOptions?: KeepStateOptions,
  ) => void;
  resetField: (
    name: string,
    options?: Partial<{
      keepDirty: boolean;
      keepTouched: boolean;
      keepError: boolean;
      defaultValue: unknown;
    }>,
  ) => void;
  resetDefaultValues: (
    values: DefaultValues<TFieldValues>,
    options?: { keepDirty?: boolean; keepIsValid?: boolean },
  ) => void;
  unregister: (
    name?: string | readonly string[],
    options?: Partial<{
      keepDirty: boolean;
      keepTouched: boolean;
      keepIsValidating: boolean;
      keepIsValid: boolean;
      keepValue: boolean;
      keepDefaultValue: boolean;
      keepError: boolean;
    }>,
  ) => void;
  setFocus: (name: string, options?: { shouldSelect?: boolean }) => void;
  subscribe: UseFormSubscribe<TFieldValues>;
  control: Control<TFieldValues, TContext, TTransformedValues>;
};

// --- Controller -----------------------------------------------------------

export type ControllerRenderProps<TValue = any, TName extends string = string> = {
  name: TName;
  value: TValue;
  /** Takes the new value, or a native event of an input. */
  onChange: (eventOrValue: any) => void;
  onBlur: () => void;
  ref: RefCallBack;
  disabled?: boolean;
};

export type UseControllerProps<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
> = {
  name: TName;
  control?: Control<TFieldValues, any, any>;
  defaultValue?: unknown;
  rules?: Omit<
    RegisterOptions<TFieldValues, TName>,
    "valueAsNumber" | "valueAsDate" | "setValueAs" | "disabled"
  >;
  shouldUnregister?: boolean;
  disabled?: boolean;
  exact?: boolean;
};

export type UseControllerReturn<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
> = {
  field: ControllerRenderProps<PathValue<TFieldValues, TName>, TName>;
  fieldState: ControllerFieldState;
  formState: FormState<TFieldValues>;
};

// --- useFieldArray --------------------------------------------------------

export type FieldArrayMethodProps = {
  shouldFocus?: boolean;
  focusIndex?: number;
  focusName?: string;
};

export type FieldArrayItem<
  TFieldValues extends FieldValues,
  TName extends string,
> =
  PathValue<TFieldValues, TName> extends ReadonlyArray<infer U> | null | undefined
    ? U
    : any;

export type FieldArrayWithId<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
  TKeyName extends string = "id",
> = FieldArrayItem<TFieldValues, TName> & Record<TKeyName, string>;

export type UseFieldArrayProps<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
  TKeyName extends string = "id",
> = {
  name: TName;
  control?: Control<TFieldValues, any, any>;
  keyName?: TKeyName;
  shouldUnregister?: boolean;
  rules?: Pick<
    RegisterOptions<TFieldValues>,
    "maxLength" | "minLength" | "required" | "validate"
  >;
};
