import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  arrayNodes,
  buildView,
  createDriver,
  enc,
  normalizeWatch,
  settle,
} from "../scenarios";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;

/** Builds the scenario's form with real react-hook-form. */
export async function mountReactScenario(scenario) {
  const rootElement = document.createElement("div");
  document.body.appendChild(rootElement);
  const lib = { z, zodResolver };
  let form;
  let release = () => {};
  let setExternalState = () => {};
  const harness = {
    root: rootElement,
    form: () => form,
    act: async (fn) => {
      await act(async () => {
        fn();
        await settle();
      });
    },
    setExternal: (value) => setExternalState(value),
    submits: [],
    events: [],
    arrays: {},
    release: () => release(),
  };

  function App() {
    const [external, setExternal] = React.useState(scenario.external);
    setExternalState = setExternal;
    form = useForm(scenario.options?.(lib, external));
    const watched = (scenario.useWatch ?? []).map((entry) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useWatch({ control: form.control, ...normalizeWatch(entry) }),
    );
    for (const node of arrayNodes(scenario.nodes)) {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      harness.arrays[node.name] = useFieldArray({
        control: form.control,
        name: node.name,
      });
    }
    React.useEffect(
      () => scenario.effect?.(form, (event) => harness.events.push(event)),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );

    const onValid = (data) => {
      harness.submits.push({ valid: JSON.parse(JSON.stringify(enc(data))) });
      if (scenario.holdSubmit) {
        return new Promise((resolve) => (release = resolve));
      }
    };
    const onInvalid = (errors) => {
      harness.submits.push({ invalid: enc(errors) });
    };

    const option = (choice) =>
      h("option", { key: choice, value: choice }, choice || "-");

    const renderNodes = (nodes) =>
      nodes.map((node) => {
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
            return h(Controller, {
              key: node.name,
              name: node.name,
              control: form.control,
              defaultValue: node.defaultValue,
              rules: node.rules,
              render: ({ field }) =>
                h(
                  "select",
                  {
                    name: field.name,
                    ref: field.ref,
                    value: field.value ?? "",
                    onChange: (event) => field.onChange(event.target.value),
                    onBlur: field.onBlur,
                  },
                  !field.value
                    ? h("option", { key: "", value: "", disabled: true }, "Select")
                    : null,
                  ...node.choices.map(option),
                ),
            });
          case "buttons":
            return h(Controller, {
              key: node.name,
              name: node.name,
              control: form.control,
              defaultValue: node.defaultValue,
              rules: node.rules,
              render: ({ field }) =>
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
            });
          case "array": {
            const array = harness.arrays[node.name];
            return h(
              "div",
              { key: node.name },
              ...array.fields.map((field, index) =>
                h(
                  "div",
                  { key: field.id },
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
                ),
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
            );
          }
          case "if":
            return form.watch(node.watch) === node.equals
              ? h("div", { key: `if:${node.watch}` }, ...renderNodes(node.then))
              : null;
        }
      });

    return h(
      FormProvider,
      form,
      h(
        "form",
        { onSubmit: form.handleSubmit(onValid, onInvalid) },
        ...renderNodes(scenario.nodes),
        h("button", { type: "submit", "data-testid": "submit" }, "Save"),
        h(
          "pre",
          { "data-testid": "view" },
          buildView(scenario, {
            formState: form.formState,
            useWatch: watched,
            renderWatch: (scenario.renderWatch ?? []).map((entry) =>
              form.watch(entry),
            ),
            fields: Object.fromEntries(
              Object.entries(harness.arrays).map(([name, array]) => [
                name,
                array.fields,
              ]),
            ),
            getValues: () => form.getValues(),
          }),
        ),
      ),
    );
  }

  const root = createRoot(rootElement);
  await act(async () => {
    root.render(h(App));
    await settle();
  });
  return {
    harness,
    unmount: async () => {
      document.activeElement?.blur?.();
      await act(async () => root.unmount());
      rootElement.remove();
    },
  };
}

/** Plays the scenario's steps on a React form and returns what was observed. */
export async function runReactScenario(scenario) {
  const { harness, unmount } = await mountReactScenario(scenario);
  const driver = createDriver(harness);
  try {
    await scenario.steps(driver);
  } finally {
    await unmount();
  }
  return driver.trace;
}
