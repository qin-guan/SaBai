import { describe, expect, it } from "vitest";
import { numericMax, vitalsFormSchema } from "~/classic/lib/validation/vitals";

const parse = (input: Record<string, unknown>) =>
  vitalsFormSchema.safeParse(input);

describe("numericMax", () => {
  it("derives the largest value of numeric(precision, scale)", () => {
    expect(numericMax(5, 2)).toBe(999.99);
    expect(numericMax(4, 2)).toBe(99.99);
  });
});

describe("vitalsFormSchema", () => {
  it("turns blank inputs into null and keeps an explicit 0", () => {
    const result = parse({ height: "", weight: "0", systolic: " " });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      height: null,
      weight: 0,
      systolic: null,
    });
  });

  it("parses numeric strings", () => {
    const result = parse({ temperature: "36.6", heartRate: "72" });
    expect(result.data).toMatchObject({ temperature: 36.6, heartRate: 72 });
  });

  it("rejects values that would overflow the column", () => {
    expect(parse({ height: "1000" }).success).toBe(false);
    expect(parse({ temperature: "100" }).success).toBe(false);
    expect(parse({ height: "999.99", temperature: "99.99" }).success).toBe(
      true,
    );
    expect(parse({ systolic: "2147483648" }).success).toBe(false);
  });

  it("rejects fractional integers and non-numbers", () => {
    expect(parse({ heartRate: "72.5" }).success).toBe(false);
    expect(parse({ hba1c: "abc" }).success).toBe(false);
  });

  it("accepts values loaded from the API", () => {
    const result = parse({
      id: "x",
      height: 150.5,
      diabetesMellitus: null,
      urineTest: null,
      visitSelect: "v",
    });
    expect(result.success).toBe(true);
  });
});
