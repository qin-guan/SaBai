import {
  BLANK_LOW_VISION,
  legacyLowVisionAnswers,
  lowVisionAcuity,
  lowVisionFromApi,
  needsLowVisionChecks,
} from "~/classic/lib/utils/lowVision";

describe("lowVisionAcuity", () => {
  it.each([
    [{ fingers: true, hand: true, light: true }, "CF"],
    [{ fingers: true, hand: false, light: false }, "CF"],
    [{ fingers: false, hand: true, light: false }, "HM"],
    [{ fingers: false, hand: false, light: true }, "LP"],
    [{ fingers: false, hand: false, light: false }, "NLP"],
    [{ fingers: null, hand: null, light: null }, ""],
    [{ fingers: false, hand: null, light: null }, ""],
  ])("%j stands for %j", (answers, code) => {
    expect(lowVisionAcuity(answers)).toBe(code);
  });
});

describe("legacyLowVisionAnswers", () => {
  it.each([
    ["CF", { fingers: true, hand: null, light: null }],
    ["hm", { fingers: false, hand: true, light: null }],
    [" LP ", { fingers: false, hand: false, light: true }],
    ["NLP", { fingers: false, hand: false, light: false }],
    ["6/9", BLANK_LOW_VISION],
    ["", BLANK_LOW_VISION],
  ])("derives answers from %j", (code, answers) => {
    expect(legacyLowVisionAnswers(code)).toEqual(answers);
  });
});

describe("needsLowVisionChecks", () => {
  it.each(["6/60", "6/120", "6/60+1", "6/120-2", " 6/60 "])(
    "requires the checks for %s",
    (value) => expect(needsLowVisionChecks(value)).toBe(true),
  );
  it.each(["6/36", "6/6", "6/600", "CF", "HM", "", "6/60+", "6/6-1"])(
    "does not require them for %j",
    (value) => expect(needsLowVisionChecks(value)).toBe(false),
  );
});

describe("lowVisionFromApi", () => {
  it("fills every reading, completing missing answers with null", () => {
    expect(
      lowVisionFromApi({
        rightEyeDegree: { fingers: true },
        leftEyeDegreeAfterGlasses: { fingers: false, hand: false, light: true },
      }),
    ).toEqual({
      rightEyeDegree: { fingers: true, hand: null, light: null },
      leftEyeDegree: null,
      rightEyeDegreeAfterGlasses: null,
      leftEyeDegreeAfterGlasses: { fingers: false, hand: false, light: true },
    });
  });

  it("returns all-null readings when there is no block", () => {
    expect(lowVisionFromApi(null)).toEqual({
      rightEyeDegree: null,
      leftEyeDegree: null,
      rightEyeDegreeAfterGlasses: null,
      leftEyeDegreeAfterGlasses: null,
    });
  });
});
