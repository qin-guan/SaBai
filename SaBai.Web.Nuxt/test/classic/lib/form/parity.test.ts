// @vitest-environment jsdom
/**
 * ~/classic/lib/form against real react-hook-form: every scenario of
 * scenarios.ts is played on a Vue form, and each snapshot (DOM values, what
 * the form renders of formState / useWatch / watch / fields, getValues(),
 * focus, what the submit handlers received) must equal the one recorded from
 * react-hook-form 7.91 in rhf-traces.json (see reference/record.spec.mjs).
 */
import traces from "./rhf-traces.json";
import { scenarios } from "./scenarios";
import { runVueScenario } from "./vueHarness";

describe("parity with react-hook-form", () => {
  for (const scenario of scenarios) {
    it(scenario.name, async () => {
      const expected = (traces as Record<string, any[]>)[scenario.name];
      expect(expected, "no recorded trace: run reference/record.spec.mjs").toBeTruthy();
      const actual = await runVueScenario(scenario);
      expect(actual.map((snapshot) => snapshot.label)).toEqual(
        expected!.map((snapshot) => snapshot.label),
      );
      for (const [index, snapshot] of actual.entries()) {
        expect(snapshot, `at "${snapshot.label}"`).toEqual(expected![index]);
      }
    });
  }
});
