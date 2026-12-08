/**
 * Types of core.js (react-hook-form's engine). They are deliberately loose:
 * the typed surface the app codes against is in types.ts.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type CoreSubject<T = any> = {
  readonly observers: { next?: (value: T) => void }[];
  next: (value: T) => void;
  subscribe: (observer: { next?: (value: T) => void }) => {
    unsubscribe: () => void;
  };
  unsubscribe: () => void;
};

export type CoreNames = {
  mount: Set<string>;
  unMount: Set<string>;
  disabled: Set<string>;
  array: Set<string>;
  watch: Set<string>;
  registerName: Set<string>;
  focus?: string;
  watchAll?: boolean;
};

export type CoreSubscribeProps = {
  name?: string | readonly string[];
  formState?: Record<string, unknown>;
  exact?: boolean;
  reRenderRoot?: boolean;
  callback: (payload: any) => void;
};

export type CoreRegisterReturn = {
  name: string;
  onChange: (event: any) => Promise<void | boolean>;
  onBlur: (event: any) => Promise<void | boolean>;
  ref: (instance: any) => void;
  disabled?: boolean;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
};

export type CoreControl = {
  register: (name: string, options?: any) => CoreRegisterReturn;
  unregister: (name?: string | readonly string[], options?: any) => void;
  getFieldState: (name: string, formState?: any) => any;
  handleSubmit: (
    onValid: (data: any, event?: any) => unknown,
    onInvalid?: (errors: any, event?: any) => unknown,
  ) => (event?: any) => Promise<any>;
  setError: (name: string, error: any, options?: any) => void;
  _subscribe: (props: CoreSubscribeProps) => () => void;
  _runSchema: (names?: readonly string[]) => Promise<{ errors: any; values?: any }>;
  _updateIsValidating: (names?: readonly string[], isValidating?: boolean) => void;
  _focusError: () => unknown;
  _getWatch: (names?: any, defaultValue?: any, isGlobal?: boolean) => any;
  _getDirty: (name?: string, data?: any) => boolean;
  _setValid: (shouldUpdateValid?: boolean) => Promise<void>;
  _setFieldArray: (
    name: string,
    values?: any[],
    method?: (...args: any[]) => any,
    args?: { argA?: unknown; argB?: unknown },
    shouldSetValues?: boolean,
    shouldUpdateFieldsAndState?: boolean,
  ) => void;
  _setDisabledField: (props: { disabled?: boolean; name: string }) => void;
  _setErrors: (errors: any) => void;
  _getFieldArray: (name: string) => any[];
  _reset: (values?: any, keepStateOptions?: any) => void;
  _resetDefaultValues: () => unknown;
  _removeUnmounted: () => void;
  _disableForm: (disabled?: boolean) => void;
  _subjects: { array: CoreSubject; state: CoreSubject };
  _proxyFormState: Record<string, boolean | "all">;
  readonly _fields: any;
  readonly _formValues: any;
  _state: {
    action: boolean;
    actionArrayLengths: Map<string, number>;
    mount: boolean;
    watch: boolean;
    keepIsValid: boolean;
  };
  readonly _defaultValues: any;
  _names: CoreNames;
  readonly _formState: any;
  _options: any;
};

export type CoreMethods = {
  control: CoreControl;
  subscribe: (props: Omit<CoreSubscribeProps, "reRenderRoot">) => () => void;
  trigger: (name?: any, options?: any) => Promise<boolean>;
  register: CoreControl["register"];
  handleSubmit: CoreControl["handleSubmit"];
  watch: (name?: any, defaultValue?: any) => any;
  setValue: (name: string, value: any, options?: any) => void;
  setValues: (values: any, options?: any) => void;
  getValues: (fieldNames?: any, config?: any) => any;
  getErrors: (fieldNames?: any) => any;
  reset: (values?: any, keepStateOptions?: any) => void;
  resetField: (name: string, options?: any) => void;
  resetDefaultValues: (values: any, options?: any) => void;
  clearErrors: (name?: any) => void;
  unregister: CoreControl["unregister"];
  setError: CoreControl["setError"];
  setFocus: (name: string, options?: any) => void;
  getFieldState: CoreControl["getFieldState"];
};

export function createFormControl(
  props?: any,
): CoreMethods & { formControl: CoreMethods };

export const EVENTS: {
  BLUR: "blur";
  FOCUS_OUT: "focusout";
  CHANGE: "change";
  SUBMIT: "submit";
  TRIGGER: "trigger";
  VALID: "valid";
};
export const VALIDATION_MODE: {
  onBlur: "onBlur";
  onChange: "onChange";
  onSubmit: "onSubmit";
  onTouched: "onTouched";
  all: "all";
};

export function get(object: any, path?: string | null, defaultValue?: any): any;
export function set(object: any, path: string, value?: any): void;
export function unset(object: any, path: string | (string | number)[]): any;
export function deepEqual(a: any, b: any, isErrorObject?: boolean): boolean;
export function cloneObject<T>(data: T): T;
export function generateId(): string;
export function generateWatchOutput(
  names: any,
  _names: CoreNames,
  formValues?: any,
  isGlobal?: boolean,
  defaultValue?: any,
): any;
export function getEventValue(event: any): any;
export function getFocusFieldName(
  name: string,
  index: number,
  options?: { shouldFocus?: boolean; focusIndex?: number; focusName?: string },
): string;
export function getNullAncestorValue(control: CoreControl, name: string): any;
export function getValidationModes(mode?: string): {
  isOnSubmit: boolean;
  isOnBlur: boolean;
  isOnChange: boolean;
  isOnAll: boolean;
  isOnTouch: boolean;
};
export function isNameInFieldArray(names: Set<string>, name: string): boolean;
export function isWatched(
  name: string,
  _names: CoreNames,
  isBlurEvent?: boolean,
): boolean;
export function iterateFieldsByAction(
  fields: any,
  action: (ref: any, name: string) => 1 | undefined | void,
  fieldsNames?: Set<string> | string[] | 0,
): true | undefined;
export function updateFieldArrayRootError(errors: any, error: any, name: string): any;
export function validateField(
  field: any,
  disabledFieldNames: Set<string>,
  formValues: any,
  validateAllFieldCriteria: boolean,
  shouldUseNativeValidation?: boolean,
  isFieldArray?: boolean,
): Promise<Record<string, any>>;
export function appendErrors(
  name: string,
  validateAllFieldCriteria: boolean,
  errors: Record<string, any>,
  type: string,
  message: unknown,
): Record<string, any>;

export function appendAt<T>(data: T[], value: T | T[]): T[];
export function prependAt<T>(data: T[], value: T | T[]): T[];
export function insert<T>(data: T[], index: number, value?: T | T[]): T[];
export function removeArrayAt<T>(data: T[], index?: number | number[]): T[];
export function moveArrayAt<T>(data: T[], from: number, to: number): T[];
export function swapArrayAt<T>(data: T[], indexA: number, indexB: number): void;
export function updateAt<T>(fieldValues: T[], index: number, value: T): T[];
export function fillEmptyArray<T>(value: T | T[]): undefined[] | undefined;
export function convertToArrayPayload<T>(value: T | T[]): T[];

export function isBoolean(value: unknown): value is boolean;
export function isFunction(value: unknown): value is (...args: any[]) => any;
export function isUndefined(value: unknown): value is undefined;
export function isObject(value: unknown): value is Record<string, any>;
export function isEmptyObject(value: unknown): boolean;
