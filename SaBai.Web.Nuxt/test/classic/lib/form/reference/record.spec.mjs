// @vitest-environment jsdom
/**
 * Records what real react-hook-form does in every scenario of ../scenarios.ts
 * into ../rhf-traces.json, the expectations of ../parity.test.ts.
 *
 * Run it from SaBai.Web (it needs React, react-hook-form and jsdom, which only
 * that package has), after changing a scenario or upgrading react-hook-form:
 *
 *   cd SaBai.Web && npx vitest run --config ../SaBai.Web.Nuxt/test/classic/lib/form/reference/vitest.config.mjs
 */
import { writeFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { scenarios } from "../scenarios";
import { runReactScenario } from "./reactHarness.mjs";

const traces = {};

for (const scenario of scenarios) {
  it(scenario.name, async () => {
    const trace = await runReactScenario(scenario);
    expect(trace.length).toBeGreaterThan(0);
    traces[scenario.name] = trace;
  });
}

afterAll(() => {
  writeFileSync(
    // Set by vitest.config.mjs (under jsdom `import.meta.url` is not a file URL).
    process.env.RHF_TRACES_FILE,
    JSON.stringify(traces, null, 1) + "\n",
  );
});
