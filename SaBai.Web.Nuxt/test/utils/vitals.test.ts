import {
  computeBmi,
  formatBloodPressure,
  formatDiabetes,
  classifyBloodPressure,
  describeBloodPressureThreshold,
  isFever,
  isTachycardia,
} from "~/utils/vitals";

describe("computeBmi", () => {
  it("computes BMI to two decimal places (including Khmer numerals)", () => {
    // 70kg at 175cm => 22.857... => "22.86" (rounded to 2 decimal places)
    expect(computeBmi("175", "70")).toBe("22.86");
    expect(computeBmi("១៧៥", "៧០")).toBe("22.86");
  });

  it("accepts numbers as well as text, and handles partly typed values", () => {
    expect(computeBmi(175, 70)).toBe("22.86");
    expect(computeBmi("1", "20")).toBe("200000.00");
    expect(computeBmi("100", "20")).toBe("20.00");
    expect(computeBmi("100.", "20")).toBe("20.00");
  });

  it("returns a placeholder when height is missing", () => {
    expect(computeBmi(null, "70")).toBe("Needs height and weight");
  });

  it("returns a placeholder when weight is missing", () => {
    expect(computeBmi("175", null)).toBe("Needs height and weight");
  });

  it("returns a placeholder for non-numeric or zero values", () => {
    expect(computeBmi("abc", "70")).toBe("Needs height and weight");
    expect(computeBmi("0", "70")).toBe("Needs height and weight");
  });
});

describe("formatBloodPressure", () => {
  it("formats present readings", () => {
    expect(formatBloodPressure(120, 80)).toBe("120 / 80");
  });

  it("uses a dash for an individually missing value", () => {
    expect(formatBloodPressure(null, 80)).toBe("- / 80");
    expect(formatBloodPressure(120, null)).toBe("120 / -");
  });

  it("collapses to a single dash when both readings are missing", () => {
    expect(formatBloodPressure(undefined, undefined)).toBe("-");
    expect(formatBloodPressure(null, null)).toBe("-");
  });
});

describe("formatDiabetes", () => {
  it("maps booleans to Yes/No", () => {
    expect(formatDiabetes(true)).toBe("Yes");
    expect(formatDiabetes(false)).toBe("No");
  });

  it("maps null to the not-asked placeholder", () => {
    expect(formatDiabetes(null)).toBe("Not applicable");
  });
});

describe("classifyBloodPressure", () => {
  it("returns null for normal readings", () => {
    expect(classifyBloodPressure(120, 70)).toBeNull();
    expect(classifyBloodPressure(139, 89)).toBeNull();
  });

  it("returns Pre-HTN when either reading reaches its threshold", () => {
    expect(classifyBloodPressure(140, 70)).toBe("Pre-HTN");
    expect(classifyBloodPressure(120, 90)).toBe("Pre-HTN");
    expect(classifyBloodPressure(140, 70)).toBe("Pre-HTN");
  });

  it("returns HTN when either reading reaches its threshold", () => {
    expect(classifyBloodPressure(160, 70)).toBe("HTN");
    expect(classifyBloodPressure(120, 100)).toBe("HTN");
  });
});

describe("hypotension and fever", () => {
  it("classifies systolic <= 90 or diastolic <= 60 as hypotension", () => {
    expect(classifyBloodPressure(90, 70)).toBe("Hypotension");
    expect(classifyBloodPressure(110, 60)).toBe("Hypotension");
    expect(classifyBloodPressure(85, 55)).toBe("Hypotension");
    expect(classifyBloodPressure(91, 61)).toBeNull();
  });

  it("lets high readings win over low ones", () => {
    expect(classifyBloodPressure(85, 100)).toBe("HTN");
    expect(classifyBloodPressure(85, 90)).toBe("Pre-HTN");
    expect(classifyBloodPressure(150, 50)).toBe("Pre-HTN");
  });

  it("explains the hypotension threshold", () => {
    expect(describeBloodPressureThreshold("Hypotension")).toBe("Flagged when systolic ≤ 90 mmHg or diastolic ≤ 60 mmHg");
  });

  it("flags temperature above 37.5 only", () => {
    expect(isFever(37.5)).toBe(false);
    expect(isFever(37.6)).toBe(true);
    expect(isFever(null)).toBe(false);
    expect(isFever(Number.NaN)).toBe(false);
  });

  it("flags heart rate above 100 only", () => {
    expect(isTachycardia(100)).toBe(false);
    expect(isTachycardia(101)).toBe(true);
    expect(isTachycardia(null)).toBe(false);
    expect(isTachycardia(Number.NaN)).toBe(false);
  });
});
