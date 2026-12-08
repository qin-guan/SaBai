import { describe, expect, it } from "vitest";
import {
  answersFor,
  applyLowVision,
  legacyLowVisionAnswers,
  lowVisionAcuity,
  lowVisionFindings,
  lowVisionRequest,
  needsLowVisionChecks,
  normalizeLowVisionResults,
} from "~/utils/lowVision";

const yes = { fingers: true, hand: true, light: true };

describe("lowVisionAcuity", () => {
  it.each([
    [{ fingers: true, hand: false, light: false }, "CF"],
    [{ fingers: false, hand: true, light: false }, "HM"],
    [{ fingers: false, hand: false, light: true }, "LP"],
    [{ fingers: false, hand: false, light: false }, "NLP"],
    [{ fingers: null, hand: null, light: true }, "LP"],
    [{ fingers: null, hand: null, light: null }, ""],
    [{ fingers: false, hand: null, light: null }, ""],
  ])("%j stands for %j", (answers, code) => {
    expect(lowVisionAcuity(answers)).toBe(code);
  });
});

describe("legacy codes", () => {
  it("derive the checks that were completed", () => {
    expect(legacyLowVisionAnswers("cf")).toEqual({ fingers: true, hand: null, light: null });
    expect(legacyLowVisionAnswers(" HM ")).toEqual({ fingers: false, hand: true, light: null });
    expect(legacyLowVisionAnswers("LP")).toEqual({ fingers: false, hand: false, light: true });
    expect(legacyLowVisionAnswers("NLP")).toEqual({ fingers: false, hand: false, light: false });
    expect(legacyLowVisionAnswers("6/9")).toEqual({ fingers: null, hand: null, light: null });
    expect(legacyLowVisionAnswers(null)).toEqual({ fingers: null, hand: null, light: null });
  });

  it("answersFor prefers recorded answers", () => {
    expect(answersFor({ rightEyeDegree: yes }, "rightEyeDegree", "CF")).toEqual(yes);
    expect(answersFor({}, "rightEyeDegree", "HM").hand).toBe(true);
    expect(answersFor(undefined, "leftEyeDegree", "")).toEqual({ fingers: null, hand: null, light: null });
  });
});

describe("needsLowVisionChecks", () => {
  it.each(["6/60", "6/120", "6/60+1", "6/120-12", " 6/60 "])("%s needs all three", (value) => {
    expect(needsLowVisionChecks(value)).toBe(true);
  });
  it.each(["6/36", "6/6", "CF", "6/600", "6/60+", "", null, undefined])("%s does not", (value) => {
    expect(needsLowVisionChecks(value)).toBe(false);
  });
});

describe("normalizeLowVisionResults", () => {
  it("copes with records that predate the field and with junk", () => {
    expect(normalizeLowVisionResults(undefined)).toEqual({});
    expect(normalizeLowVisionResults(null)).toEqual({});
    expect(normalizeLowVisionResults("x")).toEqual({});
    expect(normalizeLowVisionResults({ rightEyeDegree: null, isEmpty: true, other: yes })).toEqual({});
  });

  it("keeps the known readings with booleans or null, dropping extras", () => {
    expect(normalizeLowVisionResults({ leftEyeDegree: { fingers: true, hand: "x", extra: 1 }, isEmpty: false })).toEqual({
      leftEyeDegree: { fingers: true, hand: null, light: null },
    });
  });

  it("lowVisionRequest sends nothing without answers", () => {
    expect(lowVisionRequest(undefined)).toBeUndefined();
    expect(lowVisionRequest({ rightEyeDegree: null })).toBeUndefined();
    expect(lowVisionRequest({ rightEyeDegree: yes })).toEqual({ rightEyeDegree: yes });
  });
});

describe("applyLowVision (the API's rules, for the optimistic copy)", () => {
  const stored = { leftEyeDegree: "6/9", rightEyeDegree: "HM", lowVisionResults: { rightEyeDegree: { fingers: false, hand: true, light: null } } };

  it("stores a reading sent with answers as the acuity they stand for", () => {
    const out = applyLowVision({}, { rightEyeDegree: "6/9" }, { rightEyeDegree: { fingers: false, hand: false, light: true } });
    expect(out.readings.rightEyeDegree).toBe("LP");
    expect(out.lowVisionResults).toEqual({ rightEyeDegree: { fingers: false, hand: false, light: true } });
  });

  it.each(["6/60", "6/120+2", "6/60-1"])("keeps the %s chart reading alongside its answers", (reading) => {
    const out = applyLowVision({}, { leftEyeDegree: reading }, { leftEyeDegree: { fingers: true, hand: false, light: false } });
    expect(out.readings.leftEyeDegree).toBe(reading);
    expect(out.lowVisionResults?.leftEyeDegree).toEqual({ fingers: true, hand: false, light: false });
  });

  it("applies answers sent without the reading to the stored reading", () => {
    const out = applyLowVision(stored, {}, { rightEyeDegree: { fingers: false, hand: false, light: false } });
    expect(out.readings.rightEyeDegree).toBe("NLP");
    expect(out.readings.leftEyeDegree).toBe("6/9");
  });

  it("keeps a stored 6/60 reading when only its answers are sent", () => {
    const out = applyLowVision({ rightEyeDegree: "6/60" }, {}, { rightEyeDegree: { fingers: true, hand: true, light: true } });
    expect(out.readings.rightEyeDegree).toBe("6/60");
  });

  it("clears a reading's answers when it is sent without answers", () => {
    const out = applyLowVision(stored, { rightEyeDegree: "6/12" }, undefined);
    expect(out.readings.rightEyeDegree).toBe("6/12");
    expect(out.lowVisionResults).toBeNull();
  });

  it("keeps other readings and answers", () => {
    const both = { ...stored, leftEyeDegree: "CF", lowVisionResults: { ...stored.lowVisionResults, leftEyeDegree: { fingers: true, hand: null, light: null } } };
    const out = applyLowVision(both, { leftEyeDegree: "6/6" }, undefined);
    expect(out.lowVisionResults).toEqual({ rightEyeDegree: { fingers: false, hand: true, light: null } });
    expect(out.readings.rightEyeDegree).toBe("HM");
  });

  it("clears a reading sent blank, and leaves unsent ones", () => {
    const out = applyLowVision({ leftEyeDegreeAfterGlasses: "6/9", rightEyeDegreeAfterGlasses: "6/6" }, { leftEyeDegreeAfterGlasses: "  " }, undefined);
    expect(out.readings.leftEyeDegreeAfterGlasses).toBeNull();
    expect(out.readings.rightEyeDegreeAfterGlasses).toBe("6/6");
  });

  it("works on a record cached before the answers existed", () => {
    const out = applyLowVision({ leftEyeDegree: "CF" }, { rightEyeDegree: "6/9" }, undefined);
    expect(out.readings).toEqual({ leftEyeDegree: "CF", rightEyeDegree: "6/9", leftEyeDegreeAfterGlasses: null, rightEyeDegreeAfterGlasses: null });
    expect(out.lowVisionResults).toBeNull();
  });
});

describe("lowVisionFindings (consult summary)", () => {
  it("reads legacy records by their codes", () => {
    const found = lowVisionFindings({ rightEyeDegree: "NLP", leftEyePinhole: "HM", leftEyeDegree: "6/60" });
    expect(found).toEqual({ nlp: ["Right eye"], hm: ["Left eye"], noCf: [], noHm: [] });
    expect(lowVisionFindings(null)).toEqual({ nlp: [], hm: [], noCf: [], noHm: [] });
  });

  it("flags independent No answers even when the acuity is CF", () => {
    const found = lowVisionFindings({ rightEyeDegree: "CF", lowVisionResults: { rightEyeDegree: { fingers: true, hand: false, light: false } } });
    expect(found.nlp).toEqual(["Right eye"]);
    expect(found.noHm).toEqual(["Right eye"]);
    expect(found.noCf).toEqual([]);
  });

  it.each([
    ["6/60", { fingers: false, hand: true, light: true }, { noCf: ["Right eye"], noHm: [], nlp: [], hm: [] }],
    ["6/120", { fingers: true, hand: false, light: true }, { noCf: [], noHm: ["Right eye"], nlp: [], hm: [] }],
    ["6/60-1", { fingers: true, hand: true, light: false }, { noCf: [], noHm: [], nlp: ["Right eye"], hm: [] }],
    ["6/120", { fingers: true, hand: true, light: true }, { noCf: [], noHm: [], nlp: [], hm: [] }],
    ["6/120", { fingers: null, hand: null, light: null }, { noCf: [], noHm: [], nlp: [], hm: [] }],
  ])("flags only the failed checks for %s %j", (reading, answers, expected) => {
    expect(lowVisionFindings({ rightEyeDegree: reading, lowVisionResults: { rightEyeDegree: answers } })).toEqual(expected);
  });

  it("still reads the pinhole by its code and tolerates a null results block", () => {
    expect(lowVisionFindings({ leftEyeDegree: "CF", leftEyePinhole: "HM", lowVisionResults: null }).hm).toEqual(["Left eye"]);
  });
});
