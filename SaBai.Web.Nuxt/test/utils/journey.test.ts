import { isQueuedFor, isWaitingFor, journeySteps, matchesPatientStatus, nextStep, requiredProgress } from "~/utils/journey";
import type { Journey } from "~/utils/journey";

const blank: Journey = {
  vitals: false,
  vision: false,
  consult: false,
  dental: false,
  dentalReferred: false,
  pharmacyOrders: 0,
  pharmacyPending: 0,
};
const j = (over: Partial<Journey>): Journey => ({ ...blank, ...over });

describe("journeySteps", () => {
  it("lists the stations in clinic order", () => {
    expect(journeySteps(blank).map(s => s.key)).toEqual(["vitals", "vision", "consults", "dental", "pharmacy"]);
  });

  it("marks required steps todo and optional steps optional for a new visit", () => {
    expect(journeySteps(blank).map(s => s.state)).toEqual(["todo", "todo", "todo", "optional", "optional"]);
  });

  it("makes dental todo when a consult referred the patient", () => {
    const dental = journeySteps(j({ dentalReferred: true }))[3]!;
    expect(dental.state).toBe("todo");
    expect(dental.detail).toBe("Referred");
  });

  it("tracks pharmacy by pending and dispensed orders", () => {
    expect(journeySteps(j({ pharmacyOrders: 2, pharmacyPending: 2 }))[4]).toMatchObject({ state: "todo", detail: "2 to dispense" });
    expect(journeySteps(j({ pharmacyOrders: 2, pharmacyPending: 0 }))[4]).toMatchObject({ state: "done" });
  });
});

describe("nextStep", () => {
  it("returns the first step still to do", () => {
    expect(nextStep(j({ vitals: true }))?.key).toBe("vision");
  });

  it("skips optional steps nobody asked for", () => {
    expect(nextStep(j({ vitals: true, vision: true, consult: true }))).toBeNull();
  });

  it("includes a dental referral and undispensed medication", () => {
    expect(nextStep(j({ vitals: true, vision: true, consult: true, dentalReferred: true }))?.key).toBe("dental");
    expect(nextStep(j({ vitals: true, vision: true, consult: true, pharmacyOrders: 1, pharmacyPending: 1 }))?.key).toBe("pharmacy");
  });
});

describe("requiredProgress", () => {
  it("counts vitals, vision and consult only", () => {
    expect(requiredProgress(j({ vitals: true, dental: true }))).toEqual({ done: 1, total: 3 });
  });
});

describe("isWaitingFor", () => {
  it("waits for required stations until recorded", () => {
    expect(isWaitingFor(blank, "vitals")).toBe(true);
    expect(isWaitingFor(j({ vitals: true }), "vitals")).toBe(false);
  });

  it("waits for dental once referred or done with the consult", () => {
    expect(isWaitingFor(blank, "dental")).toBe(false);
    expect(isWaitingFor(j({ dentalReferred: true }), "dental")).toBe(true);
    expect(isWaitingFor(j({ consult: true }), "dental")).toBe(true);
    expect(isWaitingFor(j({ consult: true, dental: true }), "dental")).toBe(false);
  });

  it("only waits for pharmacy with medication to dispense", () => {
    expect(isWaitingFor(blank, "pharmacy")).toBe(false);
    expect(isWaitingFor(j({ pharmacyOrders: 1, pharmacyPending: 1 }), "pharmacy")).toBe(true);
  });
});

const now = new Date(2026, 10, 7, 0, 30);
const recent = new Date(2026, 10, 6, 23, 45); // 45 min ago, before midnight
const old = new Date(2026, 10, 6, 12, 15); // just over 12 h ago

describe("isQueuedFor", () => {
  it("queues a waiting visit started within the last 12 hours, across midnight", () => {
    expect(isQueuedFor(blank, recent, "vitals", now)).toBe(true);
    expect(isQueuedFor(j({ vitals: true }), recent, "vitals", now)).toBe(false);
  });

  it("never queues a visit started more than 12 hours ago", () => {
    expect(isQueuedFor(blank, old, "vitals", now)).toBe(false);
    expect(isQueuedFor(j({ vitals: true, vision: true }), new Date(2024, 2, 1), "consults", now)).toBe(false);
    expect(isQueuedFor(j({ pharmacyOrders: 1, pharmacyPending: 1 }), old, "pharmacy", now)).toBe(false);
  });

  it("does not queue without a visit or a visit date", () => {
    expect(isQueuedFor(null, recent, "vitals", now)).toBe(false);
    expect(isQueuedFor(blank, null, "vitals", now)).toBe(false);
  });
});

describe("matchesPatientStatus", () => {
  it("matches all journeys when no status filter is selected", () => {
    expect(matchesPatientStatus(null, null, [], now)).toBe(true);
    expect(matchesPatientStatus(blank, old, [], now)).toBe(true);
  });

  it("matches no-visit, in-progress, complete, and station waiting statuses", () => {
    expect(matchesPatientStatus(null, null, ["no-visit"], now)).toBe(true);
    expect(matchesPatientStatus(blank, recent, ["no-visit"], now)).toBe(false);
    expect(matchesPatientStatus(blank, recent, ["in-progress"], now)).toBe(true);
    expect(matchesPatientStatus(blank, recent, ["waiting:vitals"], now)).toBe(true);
    expect(matchesPatientStatus(j({ vitals: true, vision: true, consult: true }), recent, ["complete"], now)).toBe(true);
    expect(matchesPatientStatus(j({ vitals: true, vision: true, consult: true }), recent, ["in-progress"], now)).toBe(false);
    expect(matchesPatientStatus(null, null, ["complete", "no-visit"], now)).toBe(true);
  });

  it("treats an unfinished visit over 12 hours old as unfinished, not in progress or waiting", () => {
    expect(matchesPatientStatus(blank, old, ["in-progress"], now)).toBe(false);
    expect(matchesPatientStatus(blank, old, ["waiting:vitals"], now)).toBe(false);
    expect(matchesPatientStatus(blank, old, ["unfinished"], now)).toBe(true);
    expect(matchesPatientStatus(blank, recent, ["unfinished"], now)).toBe(false);
    expect(matchesPatientStatus(j({ vitals: true, vision: true, consult: true }), old, ["unfinished"], now)).toBe(false);
    expect(matchesPatientStatus(j({ vitals: true, vision: true, consult: true }), old, ["complete"], now)).toBe(true);
  });
});

describe("abandoned visits", () => {
  const abandoned = j({ abandoned: true, vitals: true });

  it("is in no station's queue, even when recent", () => {
    for (const station of ["vitals", "vision", "consults", "dental", "pharmacy"] as const) {
      expect(isWaitingFor(abandoned, station)).toBe(false);
      expect(isQueuedFor(abandoned, recent, station, now)).toBe(false);
    }
  });

  it("has no next step", () => {
    expect(nextStep(abandoned)).toBeNull();
  });

  it("matches only the abandoned status", () => {
    expect(matchesPatientStatus(abandoned, recent, ["abandoned"], now)).toBe(true);
    expect(matchesPatientStatus(abandoned, recent, ["in-progress", "complete", "waiting:vision"], now)).toBe(false);
    expect(matchesPatientStatus(abandoned, old, ["unfinished"], now)).toBe(false);
    expect(matchesPatientStatus(blank, recent, ["abandoned"], now)).toBe(false);
  });
});
