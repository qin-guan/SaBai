import { describe, expect, it } from "vitest";
import {
  isValidRiels,
  isValidUsd,
  moneyPayload,
} from "~/classic/lib/utils/referralMoney";

describe("referral money", () => {
  it("sends blanks as null", () => {
    expect(
      moneyPayload({
        amountPaidUsd: " ",
        amountPaidRiels: "",
        memberWhoPaidId: "",
      }),
    ).toEqual({
      amountPaidUsd: null,
      amountPaidRiels: null,
      memberWhoPaidId: null,
    });
  });

  it("sends amounts as numbers, keeping an explicit 0", () => {
    expect(
      moneyPayload({
        amountPaidUsd: "12.50",
        amountPaidRiels: "0",
        memberWhoPaidId: "abc",
      }),
    ).toEqual({
      amountPaidUsd: 12.5,
      amountPaidRiels: 0,
      memberWhoPaidId: "abc",
    });
  });

  it("validates USD to 2 decimals and 8 digits", () => {
    expect(isValidUsd("")).toBe(true);
    expect(isValidUsd("12.5")).toBe(true);
    expect(isValidUsd("12.345")).toBe(false);
    expect(isValidUsd("-1")).toBe(false);
    expect(isValidUsd("123456789")).toBe(false);
  });

  it("validates riels as whole int32 numbers", () => {
    expect(isValidRiels("4000")).toBe(true);
    expect(isValidRiels("1.5")).toBe(false);
    expect(isValidRiels("2147483648")).toBe(false);
  });
});
