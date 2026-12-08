import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  type VNodeChild,
} from "vue";
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useWatch,
  zodResolver,
} from "~/classic/lib/form";
import { z } from "zod";
import {
  arrayNodes,
  buildView,
  createDriver,
  enc as encode,
  normalizeWatch,
  settle,
  type FieldNode,
  type Harness,
  type Scenario,
  type Snapshot,
} from "./scenarios";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Builds the scenario's form with ~/classic/lib/form. */
export async function mountVueScenario(scenario: Scenario) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const lib = { z, zodResolver };
  const external = shallowRef(scenario.external);
  let form: any;
  let release = () => {};
  const harness: Harness = {
    root,
    form: () => form,
    act: async (fn) => {
      fn();
      await settle(nextTick);
    },
    setExternal: (value) => {
      external.value = value;
    },
    submits: [],
    events: [],
    arrays: {},
    release: () => release(),
  };

  const App = defineComponent({
    setup() {
      form = useForm(() => scenario.options?.(lib, external.value));
      const watched = (scenario.useWatch ?? []).map((entry) =>
        useWatch({ control: form.control, ...normalizeWatch(entry) } as any),
      );
      for (const node of arrayNodes(scenario.nodes)) {
        harness.arrays[node.name] = useFieldArray({
          control: form.control,
          name: node.name,
        });
      }
      let cleanup: void | (() => void);
      onMounted(() => {
        cleanup = scenario.effect?.(form, (event) => harness.events.push(event));
      });
      onBeforeUnmount(() => cleanup?.());

      const onValid = (data: unknown) => {
        harness.submits.push({ valid: JSON.parse(JSON.stringify(encode(data))) });
        if (scenario.holdSubmit) {
          return new Promise<void>((resolve) => (release = resolve));
        }
      };
      const onInvalid = (errors: unknown) => {
        harness.submits.push({ invalid: encode(errors) });
      };

      const option = (choice: string) =>
        h("option", { key: choice, value: choice }, choice || "-");

      const renderNodes = (nodes: FieldNode[]): VNodeChild[] =>
        nodes.map((node): VNodeChild => {
          switch (node.kind) {
            case "input":
              return h("input", {
                key: `${node.name}=${node.value}`,
                type: node.type ?? "text",
                ...(node.value === undefined ? {} : { value: node.value }),
                ...form.register(node.name, node.options),
              });
            case "textarea":
              return h("textarea", {
                key: node.name,
                ...form.register(node.name, node.options),
              });
            case "select":
              return h(
                "select",
                { key: node.name, ...form.register(node.name, node.options) },
                node.choices.map(option),
              );
            case "controlledSelect":
              return h(
                Controller,
                {
                  key: node.name,
                  name: node.name,
                  control: form.control,
                  defaultValue: node.defaultValue,
                  rules: node.rules,
                },
                {
                  default: ({ field }: any) =>
                    h(
                      "select",
                      {
                        name: field.name,
                        ref: field.ref,
                        value: field.value ?? "",
                        onChange: (event: any) => field.onChange(event.target.value),
                        onBlur: field.onBlur,
                      },
                      [
                        !field.value
                          ? h("option", { key: "", value: "", disabled: true }, "Select")
                          : null,
                        ...node.choices.map(option),
                      ],
                    ),
                },
              );
            case "buttons":
              return h(
                Controller,
                {
                  key: node.name,
                  name: node.name,
                  control: form.control,
                  defaultValue: node.defaultValue,
                  rules: node.rules,
                },
                {
                  default: ({ field }: any) =>
                    node.choices.map((choice) =>
                      h(
                        "button",
                        {
                          key: String(choice),
                          type: "button",
                          role: "radio",
                          "aria-checked": field.value === choice,
                          "data-testid": `${node.name}=${String(choice)}`,
                          onClick: () => field.onChange(choice),
                        },
                        String(choice),
                      ),
                    ),
                },
              );
            case "array": {
              const array = harness.arrays[node.name];
              return h("div", { key: node.name }, [
                ...array.fields.value.map((field: any, index: number) =>
                  h("div", { key: field.id }, [
                    ...renderNodes(node.row(index)),
                    h(
                      "button",
                      {
                        type: "button",
                        "data-testid": `remove:${node.name}:${index}`,
                        onClick: () => array.remove(index),
                      },
                      "Remove",
                    ),
                  ]),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    "data-testid": `append:${node.name}`,
                    onClick: () => array.append(node.appendValue),
                  },
                  "Add",
                ),
              ]);
            }
            case "if":
              return form.watch(node.watch) === node.equals
                ? h("div", { key: `if:${node.watch}` }, renderNodes(node.then))
                : null;
          }
        });

      return () =>
        h(FormProvider, { ...form }, () =>
          h("form", { onSubmit: form.handleSubmit(onValid, onInvalid) }, [
            ...renderNodes(scenario.nodes),
            h("button", { type: "submit", "data-testid": "submit" }, "Save"),
            h(
              "pre",
              { "data-testid": "view" },
              buildView(scenario, {
                formState: form.formState,
                useWatch: watched.map((entry) => entry.value),
                renderWatch: (scenario.renderWatch ?? []).map((entry) =>
                  form.watch(entry),
                ),
                fields: Object.fromEntries(
                  Object.entries(harness.arrays).map(([name, array]) => [
                    name,
                    array.fields.value,
                  ]),
                ),
                getValues: () => form.getValues(),
              }),
            ),
          ]),
        );
    },
  });

  const app = createApp(App);
  app.mount(root);
  await settle(nextTick);
  return {
    harness,
    unmount: async () => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      app.unmount();
      root.remove();
    },
  };
}

/** Plays the scenario's steps on a Vue form and returns what was observed. */
export async function runVueScenario(scenario: Scenario): Promise<Snapshot[]> {
  const { harness, unmount } = await mountVueScenario(scenario);
  const driver = createDriver(harness);
  try {
    await scenario.steps(driver);
  } finally {
    await unmount();
  }
  return driver.trace;
}
