import {
  ingredientOptions,
  type IngredientAvailability,
} from "~/classic/lib/utils/ordering";

function ingredient(
  ingredientId: string,
  ingredientName: string,
  availableQuantity = 10,
): IngredientAvailability {
  return {
    ingredientId,
    ingredientName,
    unitOfMeasurement: "tablet",
    availableQuantity,
  } as IngredientAvailability;
}

describe("ingredientOptions", () => {
  it("lists ingredients alphabetically, ignoring case", () => {
    const options = ingredientOptions(
      [
        ingredient("3", "charlie"),
        ingredient("1", "Alpha"),
        ingredient("2", "bravo"),
      ],
      [],
    );
    expect(options.map((option) => option.value)).toEqual(["1", "2", "3"]);
  });

  it("does not reorder the caller's list and keeps out-of-stock ones disabled", () => {
    const input = [ingredient("2", "Bravo", 0), ingredient("1", "Alpha")];
    const options = ingredientOptions(input, []);
    expect(input.map((i) => i.ingredientId)).toEqual(["2", "1"]);
    expect(options[0]).toMatchObject({ value: "1", disabled: false });
    expect(options[1]).toMatchObject({ value: "2", disabled: true });
  });
});
