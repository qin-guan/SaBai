/**
 * Form scenarios, described without React or Vue, so the same script can drive
 * a form built with real react-hook-form (reference/, recorded into
 * rhf-traces.json) and one built with ~/classic/lib/form (parity.test.ts).
 * A scenario is a form description plus user steps; every `snap()` records what
 * a user or the calling code can observe at that point.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type FieldNode =
  | {
      kind: "input";
      name: string;
      type?: string;
      /** register options */
      options?: Record<string, any>;
      /** `value` attribute of a radio/checkbox */
      value?: string;
    }
  | { kind: "textarea"; name: string; options?: Record<string, any> }
  | {
      kind: "select";
      name: string;
      options?: Record<string, any>;
      choices: string[];
    }
  | {
      /** `<Controller>` around a `<select>` driven by `value` (RHFDropdown). */
      kind: "controlledSelect";
      name: string;
      defaultValue?: unknown;
      rules?: Record<string, any>;
      choices: string[];
    }
  | {
      /** `<Controller>` around buttons calling `onChange(choice)` (RHFRadio). */
      kind: "buttons";
      name: string;
      defaultValue?: unknown;
      rules?: Record<string, any>;
      choices: unknown[];
    }
  | {
      /** `useFieldArray`: rows keyed by `field.id`, with append/remove buttons. */
      kind: "array";
      name: string;
      row: (index: number) => FieldNode[];
      appendValue: unknown;
    }
  | {
      /** Rendered while `form.watch(watch) === equals` (read during render). */
      kind: "if";
      watch: string;
      equals: unknown;
      then: FieldNode[];
    };

export type Lib = {
  z: typeof import("zod").z;
  zodResolver: (schema: any) => any;
};

export type Scenario = {
  name: string;
  /** `useForm` options; called again whenever `external` changes. */
  options?: (lib: Lib, external: any) => Record<string, any> | undefined;
  external?: unknown;
  nodes: FieldNode[];
  /** formState fields the form reads while rendering. */
  track?: string[];
  /** `useWatch` calls: a name, a list of names, or `null` for the whole form. */
  useWatch?: (string | string[] | null | { name: string; defaultValue: unknown })[];
  /** `form.watch(x)` calls made while rendering. */
  renderWatch?: (string | string[])[];
  /** Render `form.getValues()`. */
  renderGetValues?: boolean;
  /** Run once after mount; may return a cleanup. */
  effect?: (form: any, record: (event: unknown) => void) => void | (() => void);
  /** Keep `onValid` pending until `t.release()`. */
  holdSubmit?: boolean;
  steps: (t: Driver) => Promise<void>;
};

export const DEFAULT_TRACK = [
  "errors",
  "isDirty",
  "dirtyFields",
  "touchedFields",
  "isSubmitted",
  "isSubmitting",
  "isSubmitSuccessful",
  "submitCount",
];

// --- encoding ---------------------------------------------------------------

/** JSON-safe copy that keeps what JSON drops: NaN, undefined, elements, functions. */
export function enc(value: any, seen: any[] = []): any {
  if (value === undefined) return "<undefined>";
  if (typeof value === "number" && Number.isNaN(value)) return "<NaN>";
  if (typeof value === "function") return "<fn>";
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return `<Date ${value.toISOString()}>`;
  if (typeof Element !== "undefined" && value instanceof Element) {
    const type = value.getAttribute("type");
    return `<${value.tagName.toLowerCase()}${type ? ":" + type : ""} ${value.getAttribute("name")}>`;
  }
  if (seen.includes(value)) return "<cycle>";
  const next = [...seen, value];
  if (Array.isArray(value)) {
    const out: any[] = [];
    for (let i = 0; i < value.length; i++) out.push(i in value ? enc(value[i], next) : "<hole>");
    // Errors of a field array can carry `root` next to the indexes.
    const extra = Object.keys(value).filter((key) => Number.isNaN(+key));
    return extra.length
      ? { "<array>": out, ...Object.fromEntries(extra.map((key) => [key, enc(value[key], next)])) }
      : out;
  }
  const out: Record<string, any> = {};
  for (const key of Object.keys(value)) out[key] = enc(value[key], next);
  return out;
}

// --- DOM events, the way a browser fires them -------------------------------

const setNativeValue = (element: any, value: string) => {
  const proto = Object.getPrototypeOf(element);
  // React tracks `value` on the instance; go through the prototype so both
  // frameworks see a genuine user edit.
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
};

const valueAtFocus = new WeakMap<Element, string>();

function blurActive() {
  const active = document.activeElement as any;
  if (!active || active === document.body) return;
  if (valueAtFocus.has(active) && valueAtFocus.get(active) !== active.value) {
    active.dispatchEvent(new Event("change", { bubbles: true }));
  }
  valueAtFocus.delete(active);
  active.blur();
}

function focus(element: any) {
  if (document.activeElement === element) return;
  blurActive();
  element.focus();
  if ("value" in element) valueAtFocus.set(element, element.value);
}

export type Harness = {
  root: HTMLElement;
  form: () => any;
  /** Runs `fn`, then lets the framework and pending validation settle. */
  act: (fn: () => unknown) => Promise<void>;
  setExternal: (value: unknown) => void;
  submits: unknown[];
  events: unknown[];
  /** What each `useFieldArray` returned, by name. */
  arrays: Record<string, any>;
  release: () => void;
};

export type Snapshot = Record<string, any>;

export type Driver = ReturnType<typeof createDriver>;

export function createDriver(harness: Harness) {
  const trace: Snapshot[] = [];
  const ids = new Map<string, string>();
  const normalizeIds = (value: any): any => {
    if (Array.isArray(value)) return value.map(normalizeIds);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => {
          if (key === "id" && typeof item === "string") {
            if (!ids.has(item)) ids.set(item, `#${ids.size + 1}`);
            return [key, ids.get(item)];
          }
          return [key, normalizeIds(item)];
        }),
      );
    }
    return value;
  };

  const el = (selector: string): any => {
    const [name, value] = selector.split("=");
    const byTestId = harness.root.querySelector(`[data-testid="${selector}"]`);
    if (byTestId) return byTestId;
    const found =
      value === undefined
        ? harness.root.querySelector(`[name="${name}"]`)
        : harness.root.querySelector(`[name="${name}"][value="${value}"]`);
    if (!found) throw new Error(`No element for "${selector}"`);
    return found;
  };

  const describe = (element: any) =>
    element.type === "checkbox" || element.type === "radio"
      ? `${element.getAttribute("value") ?? ""}:${element.checked ? "on" : "off"}`
      : element.value;

  const t = {
    trace,
    el,
    arrays: harness.arrays,
    /** Types `text` at the end of the field, one key at a time. */
    type: async (selector: string, text: string) => {
      const element = el(selector);
      await harness.act(() => focus(element));
      for (const char of text) {
        await harness.act(() => {
          setNativeValue(element, element.value + char);
          element.dispatchEvent(new Event("input", { bubbles: true }));
        });
      }
    },
    clear: async (selector: string) => {
      const element = el(selector);
      await harness.act(() => focus(element));
      await harness.act(() => {
        setNativeValue(element, "");
        element.dispatchEvent(new Event("input", { bubbles: true }));
      });
    },
    select: async (selector: string, value: string) => {
      const element = el(selector);
      await harness.act(() => focus(element));
      await harness.act(() => {
        setNativeValue(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        valueAtFocus.set(element, element.value);
      });
    },
    /** Buttons, checkboxes and radios. */
    click: async (selector: string) => {
      const element = el(selector);
      await harness.act(() => focus(element));
      await harness.act(() => element.click());
    },
    blur: async () => {
      await harness.act(() => blurActive());
    },
    submit: async () => {
      const button = el("submit");
      await harness.act(() => focus(button));
      await harness.act(() => button.click());
    },
    /** Calls into the form API (`form.reset()`, `form.setValue(...)`, ...). */
    run: async (fn: (form: any) => unknown) => {
      await harness.act(() => fn(harness.form()));
    },
    setExternal: async (value: unknown) => {
      await harness.act(() => harness.setExternal(value));
    },
    release: async () => {
      await harness.act(() => harness.release());
    },
    snap: (label: string) => {
      const dom: Record<string, any> = {};
      harness.root
        .querySelectorAll("input[name],select[name],textarea[name]")
        .forEach((element: any) => {
          const name = element.getAttribute("name");
          const value = describe(element);
          if (name in dom) {
            dom[name] = ([] as any[]).concat(dom[name], value);
          } else {
            dom[name] = value;
          }
        });
      const pressed = Array.from(
        harness.root.querySelectorAll('[aria-checked="true"]'),
      ).map((element) => element.getAttribute("data-testid"));
      const active = document.activeElement as any;
      const view = JSON.parse(el("view").textContent || "{}");
      trace.push(
        normalizeIds({
          label,
          dom,
          ...(pressed.length ? { pressed } : {}),
          view,
          values: enc(harness.form().getValues()),
          focus:
            !active || active === document.body
              ? null
              : active.getAttribute("name") ||
                active.getAttribute("data-testid") ||
                active.tagName,
          submits: JSON.parse(JSON.stringify(harness.submits)),
          ...(harness.events.length
            ? { events: JSON.parse(JSON.stringify(harness.events)) }
            : {}),
        }),
      );
    },
  };
  return t;
}

/** What the form shows of its own state: rendered as JSON by both harnesses. */
export function buildView(
  scenario: Scenario,
  parts: {
    formState: Record<string, any>;
    useWatch: unknown[];
    renderWatch: unknown[];
    fields: Record<string, unknown[]>;
    getValues: () => unknown;
  },
) {
  const state: Record<string, unknown> = {};
  for (const key of scenario.track ?? DEFAULT_TRACK) {
    state[key] = parts.formState[key];
  }
  return JSON.stringify(
    enc({
      state,
      useWatch: parts.useWatch,
      renderWatch: parts.renderWatch,
      fields: parts.fields,
      ...(scenario.renderGetValues ? { getValues: parts.getValues() } : {}),
    }),
  );
}

/** Lets microtasks, timers (react-hook-form focuses in a timeout) and renders finish. */
export const settle = async (flush: () => Promise<unknown> = async () => {}) => {
  for (let i = 0; i < 3; i++) {
    await flush();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await flush();
};

/** The arrays of a form description, in order (each is one `useFieldArray`). */
export const arrayNodes = (nodes: FieldNode[]) =>
  nodes.filter(
    (node): node is Extract<FieldNode, { kind: "array" }> => node.kind === "array",
  );

export const normalizeWatch = (
  entry: NonNullable<Scenario["useWatch"]>[number],
): { name?: string | string[]; defaultValue?: unknown } =>
  entry === null
    ? {}
    : typeof entry === "string" || Array.isArray(entry)
      ? { name: entry }
      : entry;

// --- scenarios --------------------------------------------------------------

const isPositive = (value: number) => value > 0 || "Must be positive";

export const scenarios: Scenario[] = [
  {
    name: "validation timing: onSubmit, then revalidate on change",
    nodes: [
      {
        kind: "input",
        name: "name",
        options: { required: { value: true, message: "Missing Name!" } },
      },
      {
        kind: "input",
        name: "fallBelow",
        type: "number",
        options: {
          valueAsNumber: true,
          min: { value: 1, message: "Please input only positive values." },
          required: true,
        },
      },
      { kind: "textarea", name: "remarks", options: { maxLength: { value: 5, message: "Too long" } } },
    ],
    steps: async (t) => {
      t.snap("initial");
      await t.type("name", "x");
      await t.clear("name");
      await t.type("remarks", "too long text");
      await t.blur();
      t.snap("edited before submit: no errors yet");
      await t.submit();
      t.snap("submitted invalid: errors, first invalid field focused");
      await t.type("name", "Paracetamol");
      t.snap("typing clears the error of that field");
      await t.type("fallBelow", "0");
      t.snap("min rule now reported on change");
      await t.clear("fallBelow");
      t.snap("empty number: required again");
      await t.type("fallBelow", "5");
      await t.clear("remarks");
      await t.type("remarks", "ok");
      t.snap("all valid");
      await t.submit();
      t.snap("submitted valid");
    },
  },
  {
    name: "native inputs: values read from and written to the DOM",
    options: () => ({
      defaultValues: {
        text: "abc",
        quantity: 3,
        flag: true,
        other: false,
        choice: "b",
        notes: "line",
        pick: "two",
        date: "2024-05-06",
      },
    }),
    nodes: [
      { kind: "input", name: "text" },
      { kind: "input", name: "quantity", type: "number", options: { valueAsNumber: true } },
      { kind: "input", name: "flag", type: "checkbox" },
      { kind: "input", name: "other", type: "checkbox" },
      { kind: "select", name: "choice", choices: ["", "a", "b", "c"] },
      { kind: "textarea", name: "notes" },
      { kind: "input", name: "pick", type: "radio", value: "one" },
      { kind: "input", name: "pick", type: "radio", value: "two" },
      { kind: "input", name: "pick", type: "radio", value: "three" },
      { kind: "input", name: "date", type: "date" },
      { kind: "input", name: "noDefault" },
      { kind: "input", name: "noDefaultNumber", type: "number", options: { valueAsNumber: true } },
      { kind: "input", name: "noDefaultCheck", type: "checkbox" },
      { kind: "select", name: "noDefaultSelect", choices: ["", "x", "y"] },
      { kind: "input", name: "trimmed", options: { setValueAs: (v: string) => v.trim() } },
    ],
    useWatch: [null, "quantity"],
    steps: async (t) => {
      t.snap("defaults applied to the DOM");
      await t.clear("text");
      await t.type("text", "xyz");
      await t.clear("quantity");
      t.snap("empty number input is NaN");
      await t.type("quantity", "12");
      await t.click("flag");
      await t.click("other");
      await t.select("choice", "c");
      await t.type("notes", " two");
      await t.click("pick=three");
      await t.type("noDefaultNumber", "7");
      await t.click("noDefaultCheck");
      await t.select("noDefaultSelect", "y");
      await t.type("trimmed", "  padded ");
      await t.blur();
      t.snap("everything edited: dirty");
      await t.submit();
      t.snap("submitted");
      await t.clear("text");
      await t.type("text", "abc");
      await t.click("flag");
      t.snap("two fields back to default: no longer in dirtyFields");
      await t.run((form) => form.reset());
      t.snap("reset(): back to defaultValues, inputs repopulated");
      await t.type("text", "!");
      await t.run((form) =>
        form.reset({ text: "new", quantity: 9, flag: false, other: true, choice: "a", notes: "", pick: "one", date: "" }),
      );
      t.snap("reset(values): new defaults, clean");
      await t.type("text", "?");
      t.snap("dirty against the new defaults");
      await t.submit();
      t.snap("submitted after reset(values)");
    },
  },
  {
    name: "no defaultValues: empty form submits what the DOM holds",
    nodes: [
      { kind: "input", name: "name" },
      { kind: "input", name: "amount", type: "number", options: { valueAsNumber: true } },
      { kind: "input", name: "plainNumber", type: "number" },
      { kind: "input", name: "agree", type: "checkbox" },
      { kind: "select", name: "visitSelect", choices: ["", "1", "2"] },
      { kind: "select", name: "firstOption", choices: ["a", "b"] },
      { kind: "textarea", name: "remarks" },
      { kind: "input", name: "group", type: "radio", value: "x" },
      { kind: "input", name: "group", type: "radio", value: "y" },
    ],
    useWatch: ["visitSelect", { name: "name", defaultValue: "fallback" }],
    renderGetValues: true,
    steps: async (t) => {
      t.snap("initial");
      await t.submit();
      t.snap("submitted untouched");
      await t.run((form) => form.setValue("visitSelect", "2"));
      t.snap("setValue updates the select and useWatch");
      await t.select("visitSelect", "1");
      t.snap("user picks another option");
      await t.run((form) => form.setValue("name", "set", { shouldDirty: true }));
      await t.run((form) => form.setValue("amount", 4, { shouldDirty: true, shouldTouch: true }));
      t.snap("setValue with shouldDirty / shouldTouch");
      await t.run((form) => form.reset());
      t.snap("reset() without defaults");
    },
  },
  {
    name: "checkbox groups",
    options: () => ({ defaultValues: { tags: ["y"], single: "" } }),
    nodes: [
      { kind: "input", name: "tags", type: "checkbox", value: "x" },
      { kind: "input", name: "tags", type: "checkbox", value: "y" },
      { kind: "input", name: "tags", type: "checkbox", value: "z" },
      { kind: "input", name: "loose", type: "checkbox", value: "p" },
      { kind: "input", name: "loose", type: "checkbox", value: "q" },
      { kind: "input", name: "valued", type: "checkbox", value: "yes" },
    ],
    useWatch: ["tags"],
    steps: async (t) => {
      t.snap("initial");
      await t.click("tags=z");
      await t.click("tags=x");
      t.snap("two more ticked");
      await t.click("tags=y");
      await t.click("loose=q");
      await t.click("valued=yes");
      t.snap("mixed");
      await t.submit();
      t.snap("submitted");
      await t.run((form) => form.setValue("tags", ["x"]));
      t.snap("setValue on the group");
      await t.run((form) => form.reset());
      t.snap("reset");
    },
  },
  {
    name: "mode onTouched with validate functions",
    options: () => ({ mode: "onTouched" }),
    nodes: [
      {
        kind: "input",
        name: "leftEye",
        options: { validate: (v: string) => v === "" || /^\d+$/.test(v) || "Digits only" },
      },
      {
        kind: "input",
        name: "rightEye",
        options: {
          validate: {
            digits: (v: string) => v === "" || /^\d+$/.test(v) || "Digits only",
            short: (v: string) => v.length < 4 || "Too long",
          },
        },
      },
    ],
    steps: async (t) => {
      await t.type("leftEye", "6a");
      t.snap("typing before the first blur: not validated");
      await t.type("rightEye", "12345");
      t.snap("left blurred (validated), right not yet");
      await t.blur();
      t.snap("right blurred");
      await t.clear("leftEye");
      await t.type("leftEye", "6");
      t.snap("touched field revalidates on change");
      await t.clear("rightEye");
      await t.type("rightEye", "1x");
      t.snap("second validate key");
      await t.submit();
      t.snap("submit blocked");
      await t.clear("rightEye");
      await t.submit();
      t.snap("submit ok");
    },
  },
  {
    name: "setValue, setError, trigger, clearErrors",
    options: () => ({ defaultValues: { quantity: undefined, instructions: "", degree: "", after: "" } }),
    nodes: [
      {
        kind: "input",
        name: "quantity",
        type: "number",
        options: { valueAsNumber: true, required: "Missing Quantity!", validate: isPositive },
      },
      { kind: "input", name: "instructions", options: { validate: (v: string) => v.trim() !== "" || "Missing!" } },
      { kind: "input", name: "degree" },
      { kind: "input", name: "after", options: { validate: (v: string) => v !== "bad" || "Bad value" } },
    ],
    useWatch: ["after"],
    steps: async (t) => {
      await t.run((form) => form.setError("quantity", { type: "manual", message: "Only 3 left" }));
      t.snap("setError");
      await t.type("quantity", "2");
      t.snap("typing with a manual error (before submit)");
      await t.run((form) => form.setValue("after", "bad", { shouldDirty: true, shouldValidate: true }));
      t.snap("setValue shouldDirty + shouldValidate");
      await t.run((form) => form.setValue("after", "good", { shouldDirty: true, shouldValidate: true }));
      t.snap("valid again");
      await t.run((form) => form.setValue("after", "", { shouldDirty: true, shouldValidate: true }));
      t.snap("back to default: not dirty");
      await t.run((form) => form.trigger());
      t.snap("trigger(): every rule");
      await t.run((form) => form.clearErrors("instructions"));
      t.snap("clearErrors(name)");
      await t.run((form) => form.trigger("quantity", { shouldFocus: true }));
      await t.run((form) => form.clearErrors());
      t.snap("clearErrors()");
      await t.submit();
      t.snap("submit");
    },
  },
  {
    name: "zod resolver: error shapes, parsed values, field array with Controller rows",
    options: ({ z, zodResolver }) => ({
      resolver: zodResolver(
        z
          .object({
            consultation: z.string().trim().min(1, "Consultation is required"),
            count: z.string().transform((v) => (v === "" ? null : Number(v))),
            referredFor: z.string(),
            referralSummary: z.string().max(5, "Too long"),
            diagnoses: z
              .array(
                z.object({
                  details: z.string().trim().min(1, "Details are required"),
                  category: z.string().min(1, "Category is required"),
                }),
              )
              .min(1, "At least one diagnosis"),
          })
          .refine((v) => !v.referredFor || v.referralSummary.length > 0, {
            path: ["referralSummary"],
            message: "Summary is required for a referral",
          }),
      ),
      defaultValues: {
        consultation: "",
        count: "",
        referredFor: "",
        referralSummary: "",
        diagnoses: [{ details: "", category: "" }],
      },
    }),
    nodes: [
      { kind: "textarea", name: "consultation", options: { required: { value: false, message: "ignored" } } },
      { kind: "input", name: "count", type: "number" },
      { kind: "controlledSelect", name: "referredFor", defaultValue: "", rules: { required: false }, choices: ["Dental", "Vision"] },
      {
        kind: "if",
        watch: "referredFor",
        equals: "Dental",
        then: [{ kind: "input", name: "referralSummary" }],
      },
      {
        kind: "array",
        name: "diagnoses",
        appendValue: { details: "", category: "" },
        row: (i) => [
          {
            kind: "controlledSelect",
            name: `diagnoses.${i}.category`,
            defaultValue: "",
            rules: { required: "Missing Category!" },
            choices: ["Infection", "Injury"],
          },
          {
            kind: "textarea",
            name: `diagnoses.${i}.details`,
            options: { required: { value: true, message: "Missing Details!" } },
          },
        ],
      },
    ],
    useWatch: ["referredFor", "diagnoses"],
    steps: async (t) => {
      t.snap("initial");
      await t.submit();
      t.snap("invalid submit: nested errors by path, first invalid focused");
      await t.type("consultation", "  ");
      t.snap("whitespace still invalid (schema trims)");
      await t.type("consultation", "Cough");
      await t.select("diagnoses.0.category", "Injury");
      t.snap("fixed two fields: their errors go on change");
      await t.click("append:diagnoses");
      t.snap("appended row: focused, validated because already submitted");
      await t.type("diagnoses.1.details", "second");
      await t.select("diagnoses.1.category", "Infection");
      await t.click("remove:diagnoses:0");
      t.snap("removed row 0: row 1 moved up with its values and state");
      await t.select("referredFor", "Dental");
      t.snap("conditional field shown by watch");
      await t.submit();
      t.snap("refine error on the conditional field");
      await t.type("referralSummary", "toolong");
      t.snap("max length from the schema");
      await t.clear("referralSummary");
      await t.type("referralSummary", "xray");
      await t.type("count", "3");
      await t.submit();
      t.snap("valid: handler receives the parsed (transformed, trimmed) values");
      await t.click("remove:diagnoses:0");
      t.snap("last row removed: array-level error");
      await t.run((form) => form.reset());
      t.snap("reset()");
    },
  },
  {
    name: "field array with registered inputs: ids, values after remove/append/reset",
    options: () => ({
      defaultValues: { remarks: "r", diagnoses: [{ value: "a" }, { value: "b" }, { value: "c" }] },
    }),
    nodes: [
      { kind: "input", name: "remarks" },
      {
        kind: "array",
        name: "diagnoses",
        appendValue: { value: "" },
        row: (i) => [{ kind: "input", name: `diagnoses.${i}.value` }],
      },
    ],
    steps: async (t) => {
      t.snap("initial rows with ids");
      await t.type("diagnoses.1.value", "X");
      t.snap("typing does not touch `fields`");
      await t.click("remove:diagnoses:0");
      t.snap("removed first: others keep ids and typed values");
      await t.click("append:diagnoses");
      t.snap("appended: new id, new input focused");
      await t.type("diagnoses.2.value", "new");
      await t.click("remove:diagnoses:1");
      t.snap("removed middle");
      await t.submit();
      t.snap("submitted");
      await t.run((form) => form.reset({ remarks: "", diagnoses: [{ value: "z" }] }));
      t.snap("reset(values): rows replaced, new ids");
      await t.run((form) => form.reset());
      t.snap("reset()");
      await t.run((form) => form.setValue("diagnoses", [{ value: "p" }, { value: "q" }]));
      t.snap("setValue on the array");
    },
  },
  {
    name: "field array methods: prepend, insert, swap, move, update, replace",
    options: () => ({ defaultValues: { items: [{ v: "a" }, { v: "b" }] } }),
    nodes: [
      {
        kind: "array",
        name: "items",
        appendValue: { v: "" },
        row: (i) => [
          { kind: "input", name: `items.${i}.v`, options: { required: "Missing!" } },
          { kind: "buttons", name: `items.${i}.kind`, defaultValue: null, choices: ["k1", "k2"] },
        ],
      },
    ],
    steps: async (t) => {
      const array = () => t.arrays.items;
      await t.click("items.1.kind=k2");
      await t.submit();
      await t.run(() => array().prepend({ v: "" }));
      t.snap("prepend: rows shift down, new row validated and focused");
      await t.run(() => array().insert(1, { v: "ins" }, { shouldFocus: false }));
      t.snap("insert at 1");
      await t.run(() => array().swap(0, 3));
      t.snap("swap 0 and 3");
      await t.run(() => array().move(3, 1));
      t.snap("move 3 to 1");
      await t.run(() => array().update(0, { v: "upd", kind: "k1" }));
      t.snap("update 0");
      await t.run(() => array().remove([0, 2]));
      t.snap("remove two");
      await t.run(() => array().replace([{ v: "only" }]));
      t.snap("replace");
      await t.run(() => array().remove());
      t.snap("remove all");
    },
  },
  {
    name: "values option: the form follows external data",
    external: { id: "1", name: "Clinic A", remarks: "", isActive: true },
    options: (_lib, external) => ({ values: { ...external } }),
    nodes: [
      { kind: "input", name: "name", options: { required: { value: true, message: "Missing Name!" } } },
      { kind: "textarea", name: "remarks" },
      { kind: "input", name: "isActive", type: "checkbox" },
    ],
    renderGetValues: true,
    useWatch: ["name"],
    steps: async (t) => {
      t.snap("initial from values");
      await t.type("name", " edited");
      await t.click("isActive");
      t.snap("edited: dirty");
      await t.run((form) => form.reset());
      t.snap("reset(): back to the values");
      await t.clear("name");
      await t.submit();
      t.snap("invalid submit");
      await t.setExternal({ id: "1", name: "Clinic B", remarks: "moved", isActive: false });
      t.snap("new values: form reset to them");
      await t.type("remarks", "!");
      await t.setExternal({ id: "1", name: "Clinic B", remarks: "moved", isActive: false });
      t.snap("deeply equal values: edits kept");
      await t.submit();
      t.snap("submitted");
    },
  },
  {
    name: "Controller: rules, value, reset, focus",
    nodes: [
      {
        kind: "controlledSelect",
        name: "category",
        defaultValue: "",
        rules: { required: "Missing Category!" },
        choices: ["a", "b"],
      },
      {
        kind: "buttons",
        name: "gender",
        defaultValue: null,
        rules: { validate: (v: unknown) => v != null || "Missing Gender!" },
        choices: ["Male", "Female"],
      },
      { kind: "buttons", name: "hasCard", defaultValue: null, choices: [true, false] },
      { kind: "input", name: "name", options: { required: "Missing Name!" } },
    ],
    useWatch: ["gender", null],
    steps: async (t) => {
      t.snap("initial: Controller defaultValue");
      await t.submit();
      t.snap("invalid: select focused");
      await t.click("gender=Female");
      await t.select("category", "b");
      await t.click("hasCard=false");
      t.snap("chosen: errors cleared on change");
      await t.blur();
      await t.type("name", "n");
      await t.submit();
      t.snap("valid submit");
      await t.run((form) => form.reset());
      t.snap("reset(): controlled fields empty again");
      await t.submit();
      t.snap("rules still apply after reset without touching the fields");
      await t.run((form) => form.setValue("gender", "Male", { shouldValidate: true }));
      t.snap("setValue on a controlled field");
    },
  },
  {
    name: "watch() while rendering, conditional fields, subscribe, isSubmitting",
    options: () => ({ defaultValues: { hasFlag: false, age: "", color: "#ffffff", other: "" } }),
    nodes: [
      { kind: "input", name: "hasFlag", type: "checkbox" },
      { kind: "if", watch: "hasFlag", equals: true, then: [{ kind: "input", name: "age" }] },
      { kind: "input", name: "color" },
      { kind: "input", name: "other" },
    ],
    renderWatch: ["color", ["hasFlag", "age"]],
    track: ["isDirty", "isSubmitting", "isSubmitted", "errors"],
    holdSubmit: true,
    effect: (form, record) =>
      form.subscribe({
        formState: { values: true },
        callback: ({ values }: any) => record({ subscribed: enc(values) }),
      }),
    steps: async (t) => {
      t.snap("initial");
      await t.click("hasFlag");
      t.snap("flag on: field appears");
      await t.type("age", "12");
      await t.type("color", "0");
      t.snap("typed");
      await t.click("hasFlag");
      t.snap("flag off: field gone, value kept");
      await t.run((form) => {
        if (form.getValues("hasFlag") !== true && form.getValues("age") !== "") {
          form.setValue("age", "");
        }
      });
      t.snap("cleared by code");
      await t.type("other", "o");
      t.snap("an unwatched field does not re-render the watchers");
      await t.submit();
      t.snap("submitting");
      await t.release();
      t.snap("submitted");
    },
  },
];
