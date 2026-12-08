import {
  computed,
  getCurrentInstance,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  queuePostFlushCb,
  shallowRef,
  watch,
  type ComputedRef,
} from "vue";
import {
  VALIDATION_MODE,
  appendAt,
  cloneObject,
  convertToArrayPayload,
  fillEmptyArray,
  generateId,
  get,
  getFocusFieldName,
  getValidationModes,
  insert as insertAt,
  isEmptyObject,
  isObject,
  isUndefined,
  isWatched,
  iterateFieldsByAction,
  moveArrayAt,
  prependAt,
  removeArrayAt,
  set,
  swapArrayAt,
  unset,
  updateAt,
  updateFieldArrayRootError,
  validateField,
  type CoreControl,
} from "./core";
import { resolveControl } from "./internal";
import type {
  FieldArrayItem,
  FieldArrayMethodProps,
  FieldArrayWithId,
  FieldValues,
  UseFieldArrayProps,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

const ROOT_ERROR_TYPE = "root";

export type UseFieldArrayReturn<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
  TKeyName extends string = "id",
> = {
  /**
   * The rows, each with a generated `id` to use as `:key`. As in
   * react-hook-form they are a snapshot taken at the last array operation
   * (`append`, `remove`, `reset`, ...), not live input values.
   */
  fields: ComputedRef<FieldArrayWithId<TFieldValues, TName, TKeyName>[]>;
  append: (
    value: FieldArrayItem<TFieldValues, TName> | FieldArrayItem<TFieldValues, TName>[],
    options?: FieldArrayMethodProps,
  ) => void;
  prepend: (
    value: FieldArrayItem<TFieldValues, TName> | FieldArrayItem<TFieldValues, TName>[],
    options?: FieldArrayMethodProps,
  ) => void;
  remove: (index?: number | number[]) => void;
  insert: (
    index: number,
    value: FieldArrayItem<TFieldValues, TName> | FieldArrayItem<TFieldValues, TName>[],
    options?: FieldArrayMethodProps,
  ) => void;
  swap: (indexA: number, indexB: number) => void;
  move: (from: number, to: number) => void;
  update: (index: number, value: FieldArrayItem<TFieldValues, TName>) => void;
  replace: (
    value: FieldArrayItem<TFieldValues, TName> | FieldArrayItem<TFieldValues, TName>[],
  ) => void;
};

/**
 * The Vue counterpart of react-hook-form's `useFieldArray`.
 *
 * ```ts
 * const { fields, append, remove } = useFieldArray({ control, name: "diagnoses" });
 * ```
 * ```vue
 * <div v-for="(field, index) in fields" :key="field.id">
 *   <input v-bind="register(`diagnoses.${index}.value`)" />
 *   <button type="button" @click="remove(index)">Remove</button>
 * </div>
 * ```
 *
 * `fields` is a ref (unwrapped in templates once destructured; `fields.value`
 * in script). `control` is optional inside a `<FormProvider>`. `name` is fixed
 * for the lifetime of the component.
 */
export function useFieldArray<
  TFieldValues extends FieldValues = FieldValues,
  TName extends string = string,
  TKeyName extends string = "id",
>(
  props: UseFieldArrayProps<TFieldValues, TName, TKeyName>,
): UseFieldArrayReturn<TFieldValues, TName, TKeyName> {
  const control: CoreControl = resolveControl(props.control, "useFieldArray");
  const name = props.name as string;
  const keyName = (props.keyName ?? "id") as string;
  const { shouldUnregister, rules } = props;

  const fields = shallowRef<any[]>(control._getFieldArray(name));
  let ids: string[] = control._getFieldArray(name).map(generateId);
  let actioned = false;

  const setFields = (fieldValues: any[]) => {
    fields.value = fieldValues;
    if (rules) {
      control.register(name, rules);
    }
  };

  // React adds the name on every render; `reset()` forgets it in between.
  control._names.array.add(name);
  if (rules) {
    control.register(name, rules);
  }
  const stateSubscription = control._subjects.state.subscribe({
    next: () => {
      control._names.array.add(name);
    },
  });

  const arraySubscription = control._subjects.array.subscribe({
    next: ({ values, name: fieldArrayName }: { values?: unknown; name?: string }) => {
      if (fieldArrayName === name || !fieldArrayName) {
        const fieldValues = get(values, name);
        if (Array.isArray(fieldValues)) {
          setFields(fieldValues);
          ids = fieldValues.map(generateId);
        } else if (!fieldArrayName) {
          setFields([]);
          ids = [];
        }
      }
    },
  });

  const updateValues = (updatedFieldArrayValues: any[]) => {
    actioned = true;
    control._setFieldArray(name, updatedFieldArrayValues);
  };

  const append: UseFieldArrayReturn["append"] = (value, options) => {
    const appendValue = convertToArrayPayload(cloneObject(value));
    const updatedFieldArrayValues = appendAt(
      control._getFieldArray(name),
      appendValue,
    );
    control._names.focus = getFocusFieldName(
      name,
      updatedFieldArrayValues.length - 1,
      options,
    );
    ids = appendAt(ids, appendValue.map(generateId));
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    control._setFieldArray(name, updatedFieldArrayValues, appendAt, {
      argA: fillEmptyArray(value),
    });
  };

  const prepend: UseFieldArrayReturn["prepend"] = (value, options) => {
    const prependValue = convertToArrayPayload(cloneObject(value));
    const updatedFieldArrayValues = prependAt(
      control._getFieldArray(name),
      prependValue,
    );
    control._names.focus = getFocusFieldName(name, 0, options);
    ids = prependAt(ids, prependValue.map(generateId));
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    control._setFieldArray(name, updatedFieldArrayValues, prependAt, {
      argA: fillEmptyArray(value),
    });
  };

  const remove: UseFieldArrayReturn["remove"] = (index) => {
    const updatedFieldArrayValues = removeArrayAt(
      control._getFieldArray(name),
      index,
    );
    ids = removeArrayAt(ids, index);
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    if (!Array.isArray(get(control._fields, name))) {
      set(control._fields, name, undefined);
    }
    control._setFieldArray(name, updatedFieldArrayValues, removeArrayAt, {
      argA: index,
    });
  };

  const insert: UseFieldArrayReturn["insert"] = (index, value, options) => {
    const insertValue = convertToArrayPayload(cloneObject(value));
    const updatedFieldArrayValues = insertAt(
      control._getFieldArray(name),
      index,
      insertValue,
    );
    control._names.focus = getFocusFieldName(name, index, options);
    ids = insertAt(ids, index, insertValue.map(generateId));
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    control._setFieldArray(name, updatedFieldArrayValues, insertAt, {
      argA: index,
      argB: fillEmptyArray(value),
    });
  };

  const swap: UseFieldArrayReturn["swap"] = (indexA, indexB) => {
    const updatedFieldArrayValues = control._getFieldArray(name);
    swapArrayAt(updatedFieldArrayValues, indexA, indexB);
    swapArrayAt(ids, indexA, indexB);
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    control._setFieldArray(
      name,
      updatedFieldArrayValues,
      swapArrayAt,
      { argA: indexA, argB: indexB },
      false,
    );
  };

  const move: UseFieldArrayReturn["move"] = (from, to) => {
    const updatedFieldArrayValues = control._getFieldArray(name);
    moveArrayAt(updatedFieldArrayValues, from, to);
    moveArrayAt(ids, from, to);
    updateValues(updatedFieldArrayValues);
    setFields(updatedFieldArrayValues);
    control._setFieldArray(
      name,
      updatedFieldArrayValues,
      moveArrayAt,
      { argA: from, argB: to },
      false,
    );
  };

  const update: UseFieldArrayReturn["update"] = (index, value) => {
    const updateValue = cloneObject(value);
    const updatedFieldArrayValues = updateAt(
      control._getFieldArray(name),
      index,
      updateValue,
    );
    ids = [...updatedFieldArrayValues].map((item, i) =>
      !item || i === index ? generateId() : (ids[i] as string),
    );
    updateValues(updatedFieldArrayValues);
    setFields([...updatedFieldArrayValues]);
    control._setFieldArray(name, updatedFieldArrayValues, updateAt, {
      argA: index,
      argB: fillEmptyArray(value),
    });
  };

  const replace: UseFieldArrayReturn["replace"] = (value) => {
    const updatedFieldArrayValues = convertToArrayPayload(cloneObject(value));
    ids = updatedFieldArrayValues.map(generateId);
    updateValues([...updatedFieldArrayValues]);
    setFields([...updatedFieldArrayValues]);
    control._setFieldArray(
      name,
      [...updatedFieldArrayValues],
      (data: unknown) =>
        Array.isArray(data) ? data.slice(0, updatedFieldArrayValues.length) : data,
      {},
    );
  };

  /** React: `useEffect(..., [fields, name, control])`, after the rows rendered. */
  const afterFieldsRendered = () => {
    control._state.action = false;
    control._state.actionArrayLengths.delete(name);
    if (isWatched(name, control._names)) {
      control._subjects.state.next({ ...control._formState });
    }
    const validationModes = getValidationModes(control._options.mode);
    const reValidateModes = getValidationModes(control._options.reValidateMode);
    if (
      actioned &&
      (!validationModes.isOnSubmit || control._formState.isSubmitted) &&
      !reValidateModes.isOnSubmit &&
      (!validationModes.isOnBlur ||
        (control._formState.isSubmitted && reValidateModes.isOnChange))
    ) {
      const fieldArrayValues = get(control._formValues, name);
      if (control._options.resolver) {
        void control._runSchema([name]).then((result) => {
          control._updateIsValidating([name]);
          if (fieldArrayValues !== get(control._formValues, name)) {
            return;
          }
          const error = get(result.errors, name);
          const existingError = get(control._formState.errors, name);
          const existingErrorType =
            existingError &&
            (existingError.type ||
              (existingError.root && existingError.root.type));
          const existingErrorMessage =
            existingError &&
            (existingError.message ||
              (existingError.root && existingError.root.message));
          if (
            existingError
              ? (!error && existingErrorType) ||
                (error &&
                  (existingErrorType !== error.type ||
                    existingErrorMessage !== error.message))
              : error && error.type
          ) {
            if (error) {
              if (
                isObject(error) &&
                !Object.keys(error).some((key) => !Number.isNaN(+key))
              ) {
                updateFieldArrayRootError(
                  control._formState.errors,
                  { [name]: error },
                  name,
                );
              } else {
                set(control._formState.errors, name, error);
              }
            } else {
              unset(control._formState.errors, name);
            }
            control._formState.errors = { ...control._formState.errors };
            control._subjects.state.next({
              errors: control._formState.errors,
            });
          }
        });
      } else {
        const field = get(control._fields, name);
        if (field && field._f) {
          void validateField(
            field,
            control._names.disabled,
            control._formValues,
            control._options.criteriaMode === VALIDATION_MODE.all,
            control._options.shouldUseNativeValidation,
            true,
          ).then((error) => {
            if (fieldArrayValues !== get(control._formValues, name)) {
              return;
            }
            if (!isEmptyObject(error)) {
              updateFieldArrayRootError(control._formState.errors, error, name);
              control._formState.errors = { ...control._formState.errors };
              control._subjects.state.next({
                errors: control._formState.errors,
              });
            } else {
              const existingError = get(control._formState.errors, name);
              if (existingError && existingError[ROOT_ERROR_TYPE]) {
                unset(control._formState.errors, `${name}.${ROOT_ERROR_TYPE}`);
                control._formState.errors = { ...control._formState.errors };
                control._subjects.state.next({
                  errors: control._formState.errors,
                });
              }
            }
          });
        }
      }
    }
    // External updates that change `fields` (e.g. reset() or setValue() on
    // the array) already notify subscribers with the up-to-date values
    // themselves, so only re-broadcast here for genuine array method calls.
    if (actioned) {
      control._subjects.state.next({
        name,
        values: cloneObject(control._formValues),
      });
    }
    if (control._names.focus) {
      iterateFieldsByAction(control._fields, (ref, key) => {
        if (
          control._names.focus &&
          key.startsWith(control._names.focus) &&
          ref.focus
        ) {
          ref.focus();
          return 1;
        }
        return;
      });
    }
    control._names.focus = "";
    void control._setValid();
    actioned = false;
  };

  const updateMounted = (fieldName: string, mounted: boolean) => {
    const field = get(control._fields, fieldName);
    if (field && field._f) {
      field._f.mount = mounted;
    }
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      afterFieldsRendered();
      if (isUndefined(get(control._formValues, name))) {
        control._setFieldArray(name);
      }
    });
    // In React this effect runs after the effects of the rows it rendered.
    // A post-flush watcher would run before them, so it waits one more round.
    watch(fields, () => queuePostFlushCb(afterFieldsRendered), {
      flush: "post",
    });
    onBeforeUnmount(() => {
      control._state.actionArrayLengths.delete(name);
      if (!control._state.actionArrayLengths.size) {
        control._state.action = false;
      }
      const shouldKeepFieldArrayValues = !(
        control._options.shouldUnregister || shouldUnregister
      );
      if (actioned && shouldKeepFieldArrayValues) {
        control._subjects.state.next({
          name,
          values: cloneObject(control._formValues),
        });
      }
      if (
        !shouldKeepFieldArrayValues &&
        control._state.action &&
        [...control._state.actionArrayLengths.keys()].some((arrayName) =>
          name.startsWith(arrayName + "."),
        )
      ) {
        return;
      }
      if (shouldKeepFieldArrayValues) {
        updateMounted(name, false);
      } else {
        control.unregister(name);
      }
    });
  }
  onScopeDispose(() => {
    stateSubscription.unsubscribe();
    arraySubscription.unsubscribe();
  });

  return {
    swap,
    move,
    prepend,
    append,
    remove,
    insert,
    update,
    replace,
    fields: computed(() =>
      fields.value.map((field, index) => ({
        ...field,
        [keyName]: ids[index] || generateId(),
      })),
    ),
  } as UseFieldArrayReturn<TFieldValues, TName, TKeyName>;
}
