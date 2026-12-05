import { CONSULT_EDIT_WINDOW_MS } from "@/lib/constants/consults";
import { isWithinConsultEditWindow } from "@/lib/utils/consult";

describe("isWithinConsultEditWindow", () => {
  const created = new Date("2026-01-01T00:00:00Z");
  const at = (ms: number) => created.getTime() + ms;

  test("is open just after creation and at exactly 24 hours", () => {
    expect(isWithinConsultEditWindow(created, at(1000))).toBe(true);
    expect(isWithinConsultEditWindow(created, at(CONSULT_EDIT_WINDOW_MS))).toBe(
      true,
    );
  });

  test("is locked after 24 hours", () => {
    expect(
      isWithinConsultEditWindow(created, at(CONSULT_EDIT_WINDOW_MS + 1)),
    ).toBe(false);
  });

  test("accepts an ISO string", () => {
    expect(isWithinConsultEditWindow(created.toISOString(), at(1000))).toBe(
      true,
    );
  });
});
