import {
  afterAsking,
  feedbackActionLabel,
  neverAsked,
  parseFeedbackAsked,
  queueFeedback,
  shouldAskFeedback,
} from "~/utils/feedback";

describe("shouldAskFeedback", () => {
  it("asks about an action once a day", () => {
    const first = neverAsked();
    expect(shouldAskFeedback("vitals.save", first, "2026-12-09")).toBe(true);
    const asked = afterAsking("vitals.save", first, "2026-12-09");
    expect(shouldAskFeedback("vitals.save", asked, "2026-12-09")).toBe(false);
    expect(shouldAskFeedback("consult.save", asked, "2026-12-09")).toBe(true);
    expect(shouldAskFeedback("vitals.save", asked, "2026-12-10")).toBe(true);
  });

  it("never asks once turned off", () => {
    expect(shouldAskFeedback("vitals.save", { off: true, asked: {} }, "2026-12-09")).toBe(false);
  });
});

describe("afterAsking", () => {
  it("forgets earlier days and keeps the off choice", () => {
    const state = afterAsking("order.dispense", { off: false, asked: { "vitals.save": "2026-12-08" } }, "2026-12-09");
    expect(state).toEqual({ off: false, asked: { "order.dispense": "2026-12-09" } });
    expect(afterAsking("vitals.save", { off: true, asked: {} }, "2026-12-09").off).toBe(true);
  });
});

describe("parseFeedbackAsked", () => {
  it("reads what was stored", () => {
    expect(parseFeedbackAsked('{"off":true,"asked":{"vitals.save":"2026-12-09"}}')).toEqual({
      off: true,
      asked: { "vitals.save": "2026-12-09" },
    });
  });

  it("starts fresh from nothing or rubbish", () => {
    expect(parseFeedbackAsked(null)).toEqual(neverAsked());
    expect(parseFeedbackAsked("{not json")).toEqual(neverAsked());
    expect(parseFeedbackAsked('{"asked":{"vitals.save":3}}')).toEqual(neverAsked());
  });
});

describe("queueFeedback", () => {
  it("replaces a rating with its later version", () => {
    const queue = queueFeedback([], { id: "a", action: "vitals.save", rating: 4 });
    const next = queueFeedback(queue, { id: "a", action: "vitals.save", rating: 4, comment: "Quick" });
    expect(next).toEqual([{ id: "a", action: "vitals.save", rating: 4, comment: "Quick" }]);
    expect(queueFeedback(next, { id: "b", action: "consult.save", rating: 2 })).toHaveLength(2);
  });
});

describe("feedbackActionLabel", () => {
  it("names known actions and passes unknown ones through", () => {
    expect(feedbackActionLabel("order.dispense")).toBe("Dispense order");
    expect(feedbackActionLabel("something.new")).toBe("something.new");
  });
});
