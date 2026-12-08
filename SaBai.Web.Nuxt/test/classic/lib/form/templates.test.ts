// @vitest-environment jsdom
/**
 * The form layer as components use it: through templates (`v-bind="register()"`,
 * `<FormProvider v-bind>`, `<Controller v-slot>`), following the snippets of
 * app/classic/lib/form/README.md.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, nextTick, ref, type App } from "vue";
import { z } from "zod";
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
  zodResolver,
  type UseFormReturn,
} from "~/classic/lib/form";

let app: App | undefined;
let root: HTMLElement | undefined;

function mount(component: ReturnType<typeof defineComponent>) {
  root = document.createElement("div");
  document.body.appendChild(root);
  app = createApp(component);
  app.mount(root);
  return root;
}

afterEach(() => {
  app?.unmount();
  root?.remove();
  app = root = undefined;
});

/** Lets validation (promises) and the renders that follow finish. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  }
}

const $ = <T extends Element = HTMLInputElement>(selector: string) =>
  root!.querySelector(selector) as T;

/** What a browser fires when the user edits a text field and leaves it. */
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  element.focus();
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
}
async function commit(element: HTMLElement) {
  element.dispatchEvent(new Event("change", { bubbles: true }));
  element.blur();
  await settle();
}
async function submit() {
  $<HTMLFormElement>("form").dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  await settle();
}

describe("register on native inputs", () => {
  it("validates on submit, shows errors, focuses the first invalid field and revalidates on change", async () => {
    const onSubmit = vi.fn();
    let form!: UseFormReturn<{ name: string; age: number | null; notes: string }>;
    mount(
      defineComponent({
        setup() {
          form = useForm({ defaultValues: { name: "", age: null, notes: "n" } });
          const { register, handleSubmit, formState } = form;
          return { register, formState, submit: handleSubmit(onSubmit) };
        },
        template: `
          <form @submit="submit">
            <input id="name" v-bind="register('name', { required: 'Missing Name!' })" />
            <p v-if="formState.errors.name" id="name-error">{{ formState.errors.name.message }}</p>
            <input id="age" type="number" v-bind="register('age', { valueAsNumber: true, min: { value: 1, message: 'Too young' } })" />
            <p v-if="formState.errors.age" id="age-error">{{ formState.errors.age.message }}</p>
            <textarea id="notes" v-bind="register('notes')" />
            <span id="dirty">{{ formState.isDirty }}</span>
            <span id="count">{{ formState.submitCount }}</span>
          </form>`,
      }),
    );
    await settle();
    // defaultValues are written to the DOM
    expect($<HTMLTextAreaElement>("#notes").value).toBe("n");
    expect($("#dirty").textContent).toBe("false");

    await type($("#age"), "0");
    expect($("#age-error")).toBeNull(); // mode onSubmit: nothing before submit
    expect($("#dirty").textContent).toBe("true");

    await submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect($("#name-error").textContent).toBe("Missing Name!");
    expect($("#age-error").textContent).toBe("Too young");
    expect(document.activeElement).toBe($("#name"));
    expect($("#count").textContent).toBe("1");

    // reValidateMode onChange: fixed as soon as the field is edited
    await type($("#name"), "Ann");
    expect($("#name-error")).toBeNull();
    await type($("#age"), "30");
    await submit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toEqual({ name: "Ann", age: 30, notes: "n" });
  });

  it("handles one edit once although the browser fires both input and change", async () => {
    const validate = vi.fn(() => true);
    mount(
      defineComponent({
        setup() {
          const { register } = useForm({ mode: "onChange", defaultValues: { a: "", c: false } });
          return { register, validate };
        },
        template: `
          <input id="a" v-bind="register('a', { validate })" />
          <input id="c" type="checkbox" v-bind="register('c', { validate })" />`,
      }),
    );
    await settle();
    validate.mockClear();
    await type($("#a"), "x");
    expect(validate).toHaveBeenCalledTimes(1);
    await commit($("#a")); // change + blur with the same content: no second run
    expect(validate).toHaveBeenCalledTimes(1);

    validate.mockClear();
    $("#c").click(); // jsdom, like browsers: input, then change
    await settle();
    expect(validate).toHaveBeenCalledTimes(1);
  });

  it("an empty or invalid number input is NaN with valueAsNumber, a number otherwise", async () => {
    let form!: UseFormReturn<{ n: number }>;
    mount(
      defineComponent({
        setup() {
          form = useForm<{ n: number }>();
          return { register: form.register };
        },
        template: `<input id="n" type="number" v-bind="register('n', { valueAsNumber: true })" />`,
      }),
    );
    await settle();
    expect(form.getValues("n")).toBeNaN();
    await type($("#n"), "12.5");
    expect(form.getValues("n")).toBe(12.5);
    await type($("#n"), "");
    expect(form.getValues("n")).toBeNaN();
  });

  it("reset() and setValue() write to the inputs and to the state shown by the template", async () => {
    let form!: UseFormReturn<{ name: string; on: boolean }>;
    mount(
      defineComponent({
        setup() {
          form = useForm({ defaultValues: { name: "a", on: false } });
          return { register: form.register, formState: form.formState, watch: form.watch };
        },
        template: `
          <input id="name" v-bind="register('name')" />
          <input id="on" type="checkbox" v-bind="register('on')" />
          <span id="watched">{{ watch('name') }}</span>
          <span id="dirty">{{ formState.isDirty }}|{{ Object.keys(formState.dirtyFields).join() }}</span>`,
      }),
    );
    await settle();
    form.setValue("name", "b", { shouldDirty: true });
    form.setValue("on", true);
    await settle();
    expect($("#name").value).toBe("b");
    expect($("#on").checked).toBe(true);
    expect($("#watched").textContent).toBe("b");
    expect($("#dirty").textContent).toBe("true|name");

    form.reset();
    await settle();
    expect($("#name").value).toBe("a");
    expect($("#on").checked).toBe(false);
    expect($("#watched").textContent).toBe("a");
    expect($("#dirty").textContent).toBe("false|");

    form.reset({ name: "c", on: true });
    await settle();
    expect($("#name").value).toBe("c");
    expect($("#on").checked).toBe(true);
    expect($("#dirty").textContent).toBe("false|");
    await type($("#name"), "a");
    expect($("#dirty").textContent).toBe("true|name"); // dirty against the new defaults
  });

  it("follows a reactive `values` option", async () => {
    const item = ref({ name: "one" });
    mount(
      defineComponent({
        setup() {
          const { register, formState } = useForm(() => ({ values: { name: item.value.name } }));
          return { register, formState };
        },
        template: `<input id="name" v-bind="register('name')" /><i id="dirty">{{ formState.isDirty }}</i>`,
      }),
    );
    await settle();
    expect($("#name").value).toBe("one");
    await type($("#name"), "edited");
    expect($("#dirty").textContent).toBe("true");
    item.value = { name: "two" };
    await settle();
    expect($("#name").value).toBe("two");
    expect($("#dirty").textContent).toBe("false");
  });
});

describe("FormProvider, useFormContext, Controller, useWatch", () => {
  const Field = defineComponent({
    props: { name: { type: String, required: true } },
    setup() {
      const { register, formState } = useFormContext();
      return { register, formState };
    },
    template: `
      <input :id="name" v-bind="register(name, { required: 'Missing ' + name })" />
      <p v-if="formState.errors[name]" :id="name + '-error'">{{ formState.errors[name].message }}</p>`,
  });

  const Picker = defineComponent({
    components: { Controller },
    setup() {
      const { control } = useFormContext();
      return { control };
    },
    template: `
      <Controller name="kind" :control="control" :rules="{ required: 'Pick one' }" v-slot="{ field, fieldState }">
        <button v-for="k in ['a', 'b']" :key="k" type="button" :id="'kind-' + k"
          :aria-pressed="field.value === k" @click="field.onChange(k)" @blur="field.onBlur">{{ k }}</button>
        <p v-if="fieldState.error" id="kind-error">{{ fieldState.error.message }}</p>
      </Controller>`,
  });

  const Echo = defineComponent({
    setup() {
      const kind = useWatch({ name: "kind" });
      const all = useWatch();
      return { kind, all };
    },
    template: `<span id="echo">{{ kind ?? 'none' }}|{{ all.first }}</span>`,
  });

  it("shares one form between components", async () => {
    const onSubmit = vi.fn();
    let form!: UseFormReturn<{ first: string; kind: string | null }>;
    mount(
      defineComponent({
        components: { FormProvider, Field, Picker, Echo },
        setup() {
          form = useForm({ defaultValues: { first: "", kind: null } });
          return { methods: form, onSubmit };
        },
        template: `
          <FormProvider v-bind="methods">
            <form @submit="methods.handleSubmit(onSubmit)($event)">
              <Field name="first" /><Picker /><Echo />
            </form>
          </FormProvider>`,
      }),
    );
    await settle();
    expect($("#echo").textContent).toBe("none|");
    await submit();
    expect($("#first-error").textContent).toBe("Missing first");
    expect($("#kind-error").textContent).toBe("Pick one");
    expect(onSubmit).not.toHaveBeenCalled();

    $("#kind-b").click();
    await type($("#first"), "x");
    expect($("#kind-b").getAttribute("aria-pressed")).toBe("true");
    expect($("#kind-error")).toBeNull();
    expect($("#echo").textContent).toBe("b|x");
    expect(form.formState.dirtyFields).toEqual({ first: true, kind: true });

    await submit();
    expect(onSubmit.mock.calls[0][0]).toEqual({ first: "x", kind: "b" });

    form.reset();
    await settle();
    expect($("#kind-b").getAttribute("aria-pressed")).toBe("false");
    expect($("#first").value).toBe("");
    expect($("#echo").textContent).toBe("none|");
  });

  it("accepts :methods and returns null outside a provider", async () => {
    let inside: unknown;
    let outside: unknown = "unset";
    const Child = defineComponent({
      setup() {
        inside = useFormContext();
        return () => null;
      },
    });
    let form!: UseFormReturn;
    mount(
      defineComponent({
        components: { FormProvider, Child },
        setup() {
          outside = useFormContext();
          form = useForm();
          return { methods: form };
        },
        template: `<FormProvider :methods="methods"><Child /></FormProvider>`,
      }),
    );
    expect(outside).toBeNull();
    expect((inside as UseFormReturn).control).toBe(form.control);
    expect((inside as UseFormReturn).register).toBe(form.register);
  });
});

describe("useFieldArray with a zod resolver", () => {
  const schema = z.object({
    title: z.string().min(1, "Title required"),
    lines: z
      .array(z.object({ drug: z.string().min(1, "Drug required"), qty: z.number().min(1, "At least 1") }))
      .min(1, "Add a line"),
  });
  type Values = z.infer<typeof schema>;

  it("keeps ids stable, maps nested errors and submits the parsed values", async () => {
    const onSubmit = vi.fn();
    let form!: UseFormReturn<Values>;
    let lines!: ReturnType<typeof useFieldArray>;
    mount(
      defineComponent({
        setup() {
          form = useForm<Values>({
            resolver: zodResolver(schema),
            defaultValues: { title: "", lines: [{ drug: "A", qty: 1 }] },
          });
          lines = useFieldArray({ control: form.control, name: "lines" });
          const { register, handleSubmit, formState } = form;
          return { register, formState, fields: lines.fields, submit: handleSubmit(onSubmit) };
        },
        template: `
          <form @submit="submit">
            <input id="title" v-bind="register('title')" />
            <div v-for="(field, i) in fields" :key="field.id" class="row" :data-id="field.id">
              <input class="drug" v-bind="register(\`lines.\${i}.drug\`)" />
              <input class="qty" type="number" v-bind="register(\`lines.\${i}.qty\`, { valueAsNumber: true })" />
              <p class="err">{{ formState.errors.lines?.[i]?.drug?.message }}|{{ formState.errors.lines?.[i]?.qty?.message }}</p>
            </div>
            <p id="root-error">{{ formState.errors.lines?.root?.message ?? formState.errors.lines?.message }}</p>
            <p id="title-error">{{ formState.errors.title?.message }}</p>
          </form>`,
      }),
    );
    await settle();
    const rows = () => Array.from(root!.querySelectorAll<HTMLElement>(".row"));
    const firstId = rows()[0].dataset.id;
    expect(firstId).toBeTruthy();

    lines.append({ drug: "", qty: 0 }, { shouldFocus: false });
    await settle();
    expect(rows()).toHaveLength(2);
    expect(rows()[0].dataset.id).toBe(firstId);
    expect(rows()[1].dataset.id).not.toBe(firstId);

    await submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect($("#title-error").textContent).toBe("Title required");
    expect(rows()[0].querySelector(".err")!.textContent).toBe("|");
    expect(rows()[1].querySelector(".err")!.textContent).toBe("Drug required|At least 1");
    expect(document.activeElement).toBe($("#title"));

    // removing the first row moves the second one (and its values) up
    const secondId = rows()[1].dataset.id;
    await type(rows()[1].querySelector<HTMLInputElement>(".drug")!, "B");
    await type(rows()[1].querySelector<HTMLInputElement>(".qty")!, "3");
    lines.remove(0);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].dataset.id).toBe(secondId);
    expect(rows()[0].querySelector<HTMLInputElement>(".drug")!.value).toBe("B");
    expect(form.getValues("lines")).toEqual([{ drug: "B", qty: 3 }]);

    await type($("#title"), "Rx");
    await submit();
    expect(onSubmit.mock.calls[0][0]).toEqual({ title: "Rx", lines: [{ drug: "B", qty: 3 }] });

    lines.remove();
    await settle();
    await submit();
    expect($("#root-error").textContent).toBe("Add a line");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
