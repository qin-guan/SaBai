import { validateSplits } from "~/utils/medicationStock";
import type { SplitPayload } from "~/utils/medicationStock";
import { MAX_SPLITS } from "~/utils/medicationStock";

function makeSplit(overrides: Partial<SplitPayload> = {}): SplitPayload {
  return {
    quantity: 5,
    location: "Shelf A",
    stockStatus: "active",
    remarks: "",
    ...overrides,
  };
}

describe("validateSplits", () => {
  it("rejects when there are no splits", () => {
    expect(validateSplits([], 10)).toEqual({
      success: false,
      message: "Add at least 2 new batches.",
    });
  });

  it("rejects if there is only one split", () => {
    expect(validateSplits([makeSplit({ quantity: 10 })], 10)).toEqual({
      success: false,
      message:
        "A split needs at least 2 new batches. To change this batch, edit it instead.",
    });
  });

  it("rejects if the length of splits exceed MAX_SPLITS", () => {
    const splits = Array.from({ length: MAX_SPLITS + 1 }, (_, index) =>
      makeSplit({ quantity: 1, location: `Shelf ${index}` }),
    );

    expect(validateSplits(splits, splits.length)).toEqual({
      success: false,
      message: "Split into " + MAX_SPLITS + " batches at most.",
    });
  });

  it("rejects if the total quantity in the splits does not equal the parent split quantity", () => {
    const splits = [
      makeSplit({ quantity: 4, location: "Shelf A" }),
      makeSplit({ quantity: 5, location: "Shelf B" }),
    ];

    expect(validateSplits(splits, 10)).toEqual({
      success: false,
      message: "The new batches must add up to the batch quantity.",
    });
  });

  it("rejects if splits are not distinct", () => {
    const splits = [makeSplit({ quantity: 5 }), makeSplit({ quantity: 5 })];

    expect(validateSplits(splits, 10)).toEqual({
      success: false,
      message: "Two of the new batches are the same. Change one of them.",
    });
  });

  it("accepts distinct splits that sum to the parent quantity at MAX_SPLITS", () => {
    const splits = Array.from({ length: MAX_SPLITS }, (_, index) =>
      makeSplit({ quantity: 1, location: `Shelf ${index}` }),
    );

    expect(validateSplits(splits, MAX_SPLITS)).toEqual({
      success: true,
      message: "Splits are valid!",
    });
  });

  it("accepts splits that differ only by stock status", () => {
    const splits = [
      makeSplit({ quantity: 3, stockStatus: "active" }),
      makeSplit({ quantity: 7, stockStatus: "donated" }),
    ];

    expect(validateSplits(splits, 10)).toEqual({
      success: true,
      message: "Splits are valid!",
    });
  });

  it("rejects a split of a batch whose units are all reserved", () => {
    const splits = [makeSplit({ quantity: 1 }), makeSplit({ quantity: 1, location: "Shelf B" })];
    expect(validateSplits(splits, 0, 5)).toEqual({
      success: false,
      message: "All of this batch is reserved for pending orders, so you can't split it.",
    });
  });

  it("asks for the unreserved units when some are reserved", () => {
    const splits = [makeSplit({ quantity: 5 }), makeSplit({ quantity: 5, location: "Shelf B" })];
    expect(validateSplits(splits, 6, 4)).toEqual({
      success: false,
      message: "The new batches must add up to the 6 units that are not reserved (now 10). The other 4 are reserved for pending orders.",
    });
    expect(validateSplits(splits, 6, 4, "tablet").message).toBe(
      "The new batches must add up to the 6 tablets that are not reserved (now 10 tablets). The other 4 tablets are reserved for pending orders.",
    );
    expect(validateSplits(splits, 6, 0, "mL").message).toBe("The new batches must add up to 6 mL (now 10 mL).");
    const fitting = [makeSplit({ quantity: 2 }), makeSplit({ quantity: 4, location: "Shelf B" })];
    expect(validateSplits(fitting, 6, 4).success).toBe(true);
  });
});
