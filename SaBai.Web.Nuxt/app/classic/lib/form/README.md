# `~/classic/lib/form` – react-hook-form for the classic Vue port

The subset of `react-hook-form` 7.91 and `@hookform/resolvers/zod` (zod 4) that
SaBai.Web uses, with the same names, arguments and behaviour, so a React form
ports line by line.

```ts
import {
  useForm, FormProvider, useFormContext, useWatch, useFieldArray,
  Controller, useController, useFormState, zodResolver,
  type RegisterOptions, type SubmitHandler, type UseFormReturn, type FieldErrors, type Control,
} from "~/classic/lib/form";
```

How it is built: `core.js` is react-hook-form's own framework-independent
engine (`createFormControl`, validation, field-array helpers), copied unchanged
from the published package (MIT, see the file header). Only the React bindings
(`useForm`, `useWatch`, `useFieldArray`, `Controller`, `FormProvider`) and the
zod resolver are rewritten for Vue. Validation rules, timing, dirty/touched
tracking, error shapes and `reset` semantics are therefore RHF's, not a
re-implementation.

## The five rules that differ from React

1. **Call `register(...)` in the template** (or in a function the template
   calls), never once in `setup`. React registers on every render; so must we,
   or fields are lost after `reset()` and in conditional blocks.
2. **Read `formState.x` in the template or in a `computed`.** `formState` is a
   plain object with reactive getters. Do not destructure its fields in
   `setup` (`const { errors } = formState` freezes them). Destructuring
   `formState` itself out of the form is fine.
3. **`handleSubmit(fn)` returns the handler.** In a template write
   `@submit="handleSubmit(onSubmit)($event)"`, or build it once in `setup`:
   `const submit = handleSubmit(onSubmit)` and `@submit="submit"`. Do not add
   `.prevent`; it prevents the default itself, as in React.
4. **Options that depend on props or state are passed as a getter**:
   `useForm(() => ({ values: ... }))`. A plain object is read once.
5. **`useWatch` returns a ref, `useFieldArray().fields` a computed ref.** Use
   `.value` in script. `watch(name)` and `getValues()` return plain values, as
   in React; they are reactive when called in a template or `computed`.

## Cheat sheet

### useForm, native inputs, errors, submit

```tsx
// React
const { register, handleSubmit, formState: { errors, isSubmitting }, reset } =
  useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", age: null } });
const onSubmit: SubmitHandler<Values> = async (data) => { await save(data); reset(); };

<form onSubmit={handleSubmit(onSubmit)}>
  <input {...register("name", { required: "Missing Name!" })} />
  {errors.name && <p>{errors.name.message}</p>}
  <input type="number" {...register("age", { valueAsNumber: true })} />
  <button disabled={isSubmitting}>Save</button>
</form>
```

```vue
<script setup lang="ts">
const { register, handleSubmit, formState, reset } =
  useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", age: null } });
const onSubmit: SubmitHandler<Values> = async (data) => { await save(data); reset(); };
const submit = handleSubmit(onSubmit);
</script>

<template>
  <form @submit="submit">
    <input v-bind="register('name', { required: 'Missing Name!' })" />
    <p v-if="formState.errors.name">{{ formState.errors.name.message }}</p>
    <input type="number" v-bind="register('age', { valueAsNumber: true })" />
    <button :disabled="formState.isSubmitting">Save</button>
  </form>
</template>
```

- `register()` returns `{ name, onInput, onChange, onBlur, ref }` (plus
  `disabled` when that option is given). `v-bind` it; do not also use `v-model`
  or `:value` on the same input (the form owns the DOM value, as in React).
- Put `v-bind="register(...)"` after attributes it should win over and before
  ones that should win over it, as with `{...register()}`.
- `handleSubmit(onValid, onInvalid)` outside a form: `await handleSubmit(fn)()`.
- Dynamic names: ``v-bind="register(`items.${i}.name`)"``.
- Errors in script: `computed(() => formState.errors[props.name])`.
- Nested errors: `formState.errors.items?.[i]?.name?.message`; an error on a
  field array itself is at `errors.items.root` (or `errors.items` when the
  array has no registered rows).

### register on a component

`register()` works on a component when its root element is the native
`<input>`/`<select>`/`<textarea>` (attributes and listeners fall through, the
ref resolves to the element):

```tsx
<TextInput {...register("name")} />            // React
```
```vue
<TextInput v-bind="register('name')" />
```

If the input is not the root, forward the attributes to it (`blur` does not
bubble, so the listeners must sit on the input itself):

```vue
<script setup lang="ts">defineOptions({ inheritAttrs: false });</script>
<template><div class="wrap"><input v-bind="$attrs" /></div></template>
```

For components that do not expose a native input, use `Controller`.

### FormProvider / useFormContext

```tsx
const methods = useForm<Values>();
<FormProvider {...methods}><form onSubmit={methods.handleSubmit(onSubmit)}>...</form></FormProvider>
// child
const { register, control, formState, setValue, getValues } = useFormContext<Values>();
```

```vue
<script setup lang="ts">
const methods = useForm<Values>();
</script>
<template>
  <FormProvider v-bind="methods">
    <form @submit="methods.handleSubmit(onSubmit)($event)">...</form>
  </FormProvider>
</template>
```
```ts
// child, in setup
const { register, control, formState, setValue, getValues } = useFormContext<Values>();
```

`<FormProvider :methods="methods">` is accepted too. `useFormContext()` returns
`null` outside a provider (as RHF does). `useWatch`, `useFieldArray`,
`Controller` and `useFormState` find the provider's `control` when none is
passed, and throw without either.

The ready-made fields live in `~/classic/components/interactive/RHF/`
(`RHFInput.vue`, `RHFTextArea.vue`, `RHFDropdown.vue`, `RHFRadio.vue`); they
need a `FormProvider` and keep the React props. Extra native attributes fall
through to the input: `<RHFInput name="age" label="Age" type="number" :min="0" placeholder="Years" />`.

### Controller

```tsx
<Controller name="kind" control={control} rules={{ required: "Pick one" }}
  render={({ field, fieldState }) => (
    <Picker value={field.value} onChange={field.onChange} onBlur={field.onBlur} ref={field.ref} />
  )} />
```

```vue
<Controller name="kind" :control="control" :rules="{ required: 'Pick one' }" v-slot="{ field, fieldState, formState }">
  <Picker :value="field.value" :onChange="field.onChange" :onBlur="field.onBlur" :ref="field.ref" />
  <p v-if="fieldState.error">{{ fieldState.error.message }}</p>
</Controller>
```

- Props: `name`, `control?`, `rules?`, `defaultValue?`, `shouldUnregister?`,
  `disabled?`. The `render` prop becomes the default slot.
- `field` = `{ name, value, onChange, onBlur, ref, disabled? }`.
  `field.onChange` takes a value or an event (`@change="field.onChange"` on a
  native input works). `fieldState` = `{ invalid, isDirty, isTouched, isValidating, error }`.
- `field.ref` is optional; give it to the focusable element (or an object with
  `focus()`) so the field is focused on a failed submit.
- For a `<select>` driven by `field.value`, set the value through a ref
  function rather than `:value` (see `RHFDropdown.vue`).
- `useController(props)` exists for script use: it returns
  `{ field, fieldState, formState, render }`. Call `render()` at the start of
  every render of the component (it registers the field, as React's hook does
  on each render). Prefer `<Controller>`, which does this itself.

### watch / useWatch

```tsx
const dob = watch("dob");                       // re-renders the form component
const [a, b] = watch(["a", "b"]);
const kind = useWatch({ control, name: "kind" });
const all = useWatch({ control });
{watch("flag") === true && <Extra />}
```

```ts
const dob = computed(() => watch("dob"));       // .value in script
const pair = computed(() => watch(["a", "b"]));
const kind = useWatch({ control, name: "kind" }); // Readonly<Ref>: kind.value
const all = useWatch({ control });               // all.value.someField
```
```vue
<Extra v-if="watch('flag') === true" />
```

- `useWatch({ name })` accepts a string, an array of names, or a getter/ref of
  either; `defaultValue`, `exact`, `disabled` as in RHF. `control` may be
  omitted under a `FormProvider`.
- React `useEffect(() => {...}, [watchedValue])` becomes
  `watch(kind, (value) => {...})` with Vue's `watch` (import it as
  `import { watch as vueWatch } from "vue"` when the form's `watch` is in
  scope). Prefer no `immediate`; if the effect must also run initially, run it
  in `onMounted` (see Known gaps).
- `subscribe({ name?, formState, callback })` and
  `watch((values, { name, type }) => {...})` behave as in RHF and return an
  unsubscribe function / subscription; clean up in `onScopeDispose`.

### useFieldArray

```tsx
const { fields, append, remove } = useFieldArray({ control, name: "items" });
{fields.map((field, i) => (
  <div key={field.id}>
    <input {...register(`items.${i}.name`)} />
    <button type="button" onClick={() => remove(i)}>x</button>
  </div>
))}
<button type="button" onClick={() => append({ name: "" })}>Add</button>
```

```vue
<script setup lang="ts">
const { fields, append, remove } = useFieldArray({ control, name: "items" });
</script>
<template>
  <div v-for="(field, i) in fields" :key="field.id">
    <input v-bind="register(`items.${i}.name`)" />
    <button type="button" @click="remove(i)">x</button>
  </div>
  <button type="button" @click="append({ name: '' })">Add</button>
</template>
```

- `fields` is a `ComputedRef` (`fields.value.length` in script). Always key
  rows by `field.id`, never by index.
- Methods: `append`, `prepend`, `insert`, `remove`, `swap`, `move`, `update`,
  `replace`, with RHF's arguments (including `{ shouldFocus, focusIndex, focusName }`).
- Options: `control?`, `name` (fixed for the life of the component), `keyName?`,
  `rules?`, `shouldUnregister?`.
- Rows may hold `register`ed inputs, `Controller`s or both.

### reset, setValue, getValues, trigger, setError, clearErrors, setFocus

Identical calls, usable anywhere (handlers, watchers, after `await`):

```ts
reset();                                   // back to defaultValues, state cleared
reset(newValues);                          // newValues become the defaults
reset(values, { keepDirty: true, keepErrors: true, keepDefaultValues: true /* ... */ });
setValue("name", "x", { shouldDirty: true, shouldValidate: true, shouldTouch: true });
getValues(); getValues("name"); getValues(["a", "b"]);
await trigger(); await trigger("name"); await trigger(["a", "b"], { shouldFocus: true });
setError("name", { type: "server", message: "Taken" }); setError("root.serverError", { message });
clearErrors(); clearErrors("name");
setFocus("name", { shouldSelect: true });
resetField("name"); unregister("name"); getFieldState("name");
```

### Reactive options (`values`, `disabled`, resolver built from props)

```tsx
const form = useForm<Fields>({ values: { id: item.id, name: item.name } });   // React
```
```ts
const form = useForm<Fields>(() => ({ values: { id: props.item.id, name: props.item.name } }));
```

The form resets to `values` whenever they change deeply, as in RHF.

### zodResolver

`zodResolver(schema, schemaOptions?, { mode?: "async" | "sync", raw?: boolean })`,
same as `@hookform/resolvers/zod` for zod 4: the submit handler receives the
parsed output (transforms/coercions applied), errors are
`{ type: <zod issue code>, message }` nested by path, the first issue per field
wins (`criteriaMode: "all"` adds `types`).

### Types

`FieldValues`, `Path`, `FieldPath`, `PathValue`, `DefaultValues`, `DeepPartial`,
`Mode`, `FieldError`, `FieldErrors`, `ErrorOption`, `RegisterOptions`,
`FormState`, `Resolver`, `SubmitHandler`, `SubmitErrorHandler`, `UseFormProps`,
`UseFormReturn`, `UseFormRegisterReturn`, `Control`, `ControllerRenderProps`,
`ControllerFieldState`, `UseControllerProps`, `UseControllerReturn`,
`UseFieldArrayProps`, `UseFieldArrayReturn`, `FieldArrayWithId`,
`KeepStateOptions`, `SetValueConfig`.

They are looser than RHF's: any string is accepted as a field name (the value
is typed when the name is a known path), and `RegisterOptions` is not
parameterised by field. Type arguments written for RHF still compile.

## Behaviour verified against real react-hook-form

`test/classic/lib/form/parity.test.ts` plays the same scripted forms against
this library and against react-hook-form 7.91 + React 19 (recorded in
`rhf-traces.json`) and requires identical DOM values, `formState`, watched
values, field-array rows/ids, focus and submit payloads after every step. The
same comparison was also run once in real Chromium for both frameworks. Covered:

- Validation timing: `mode` `onSubmit` (the default, with revalidation on
  change after the first submit) and `onTouched`; a failed submit focuses the
  first invalid field; `isSubmitted`, `submitCount`, `isSubmitSuccessful`,
  `isSubmitting`.
- Rules `required`, `min`, `maxLength`, `validate` (function and object), as
  `true`, a message string or `{ value, message }`.
- Native inputs: text, number, date, checkbox (boolean and grouped arrays),
  radio groups, `select`, `textarea`; `valueAsNumber` (empty → `NaN`),
  `setValueAs`; forms without `defaultValues`.
- One user edit is handled once, although browsers fire `input` and `change`.
- `isDirty`/`dirtyFields` against the defaults (typing a value back makes the
  field clean), `touchedFields`, `isValid`.
- `reset()`, `reset(values)`, `setValue` with `shouldDirty`/`shouldValidate`/
  `shouldTouch`, `setError`, `clearErrors`, `trigger` (all, by name,
  `shouldFocus`), the `values` option.
- zod resolver: nested and array error shapes, `refine` with `path`,
  transforms, field-array root errors.
- `useFieldArray`: stable ids, values/errors/dirty state after every method,
  rows with registered inputs and with `Controller`s, `reset` and `setValue` on
  the array.
- `Controller`: `rules`, value updates, `reset`, focus through `field.ref`.
- `watch()` in render, conditionally rendered fields, `useWatch`, `subscribe`.

`templates.test.ts` and `zodResolver.test.ts` check the snippets above as
written (templates, provider, slots) and the resolver on its own.

Not exercised by the comparison, but served by the same unchanged engine code
as in react-hook-form: `mode` `onChange`/`onBlur`/`all`, `reValidateMode`,
`max`, `minLength`, `pattern`, `valueAsDate`, `deps`, `resetField`,
`unregister`, `setFocus`, `reset` keep-options, `criteriaMode`.

To re-record the reference after changing `scenarios.ts`:

```sh
cd SaBai.Web && npx vitest run --config ../SaBai.Web.Nuxt/test/classic/lib/form/reference/vitest.config.mjs
```

## Known gaps and differences

- **Effects that ran on first render.** A Vue `watch(..., { immediate: true })`
  or code in `setup` runs before the inputs exist, whereas a React effect runs
  after mount. `getValues()` then returns the default values and `setValue`
  is applied to the form values but an input mounted later shows it only
  because it registers afterwards. Port `useEffect(fn, [])` to `onMounted(fn)`.
- **Focus order on a failed submit** follows the order in which fields first
  registered (as in RHF). Vue and React can register in a different order when
  fields are created later or sit inside slots of different components, so the
  field that receives focus can differ in such forms.
- **Reordering a field array while one of its inputs has focus.** Vue and React
  move different DOM nodes for the same reorder; browsers blur a node that is
  moved, so after `swap`/`move` the previously focused row can end up
  `touched` here where it is not in React (or the reverse).
- **`:value`/`v-model` together with `register`** is unsupported; a bound
  `:value` on an input registered before mount can be read as a user edit.
- `useFieldArray`'s `name` and `useForm`'s non-getter options are not
  reactive (see rule 4).
- Not bound (unused by SaBai.Web): async `defaultValues` (a function/promise),
  the `<Form>` component, `createFormControl` as public API, `useForm({ formControl })`,
  `shouldUseNativeValidation` is untested, `delayError` is untested.
- Vue trims `class` strings, so a class built as `` `a ${className}` `` with an
  empty `className` has no trailing space as it has in React's HTML.
