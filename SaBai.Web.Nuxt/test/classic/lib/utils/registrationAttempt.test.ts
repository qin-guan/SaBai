import { describe, expect, it } from "vitest";
import {
  createRegistrationAttempt,
  isRegistrationRejected,
  registrationCorrections,
  registrationErrorMessage,
  uuidv7,
} from "~/classic/lib/utils/registrationAttempt";

const apiError = (status: number, data?: unknown) =>
  Object.assign(new Error("Request failed"), { status, data });

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe("uuidv7", () => {
  it("makes distinct version 7 UUIDs", () => {
    const pattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(uuidv7()).toMatch(pattern);
    expect(uuidv7()).not.toBe(uuidv7());
  });
});

describe("isRegistrationRejected", () => {
  it.each([400, 403, 404, 409, 422])("treats %i as a refusal", (status) => {
    expect(isRegistrationRejected(apiError(status))).toBe(true);
  });

  it.each([401, 408, 429, 500, 502, 503, 504])(
    "treats %i as unconfirmed",
    (status) => {
      expect(isRegistrationRejected(apiError(status))).toBe(false);
    },
  );

  it("treats a network failure as unconfirmed", () => {
    expect(isRegistrationRejected(new TypeError("Failed to fetch"))).toBe(false);
  });
});

describe("registrationErrorMessage", () => {
  it("shows the server's reason for a refusal", () => {
    expect(
      registrationErrorMessage(apiError(400, { detail: "Name is required." })),
    ).toBe("Patient not created. Name is required.");
  });

  it("says a retry is safe when the server did not answer", () => {
    expect(registrationErrorMessage(new TypeError("Failed to fetch"))).toContain(
      "will not create a duplicate",
    );
  });
});

describe("createRegistrationAttempt", () => {
  it("keeps the ids while the outcome is unknown", () => {
    const attempt = createRegistrationAttempt(counter());
    const first = attempt.ids();
    attempt.failed(new TypeError("Failed to fetch"));
    attempt.failed(apiError(503));
    expect(attempt.ids()).toEqual(first);
    expect(first).toEqual({ id: "id-1", visitId: "id-2" });
  });

  it("takes new ids after the server refused", () => {
    const attempt = createRegistrationAttempt(counter());
    const first = attempt.ids();
    attempt.failed(apiError(400));
    expect(attempt.ids()).not.toEqual(first);
  });

  it("takes new ids for the next patient", () => {
    const attempt = createRegistrationAttempt(counter());
    const first = attempt.ids();
    attempt.finish();
    expect(attempt.ids()).toEqual({ id: "id-3", visitId: "id-4" });
    expect(first.id).toBe("id-1");
  });
});

describe("registrationCorrections", () => {
  const sent = {
    id: "p",
    visitId: "v",
    name: " Alice Tan ",
    identificationNumber: undefined,
    contactNo: "",
    gender: "female" as const,
    dateOfBirth: "2000-01-02T00:00:00.000Z",
    drugAllergy: "None",
    hasPoorCard: true,
    hasBS2Card: false,
    hasSabaiCard: false,
    toGetReport: false,
    villageCodeId: "village",
  };
  const created = {
    id: "p",
    name: "Alice Tan",
    identificationNumber: null,
    contactNo: null,
    gender: "female" as const,
    dateOfBirth: "2000-01-02T00:00:00+00:00",
    drugAllergy: "None",
    hasPoorCard: true,
    hasBS2Card: false,
    hasSabaiCard: false,
    toGetReport: false,
    villageCodeId: "village",
    villageCode: "PC",
    displayId: "PC0001",
    filterString: "",
    lastVisitDate: "",
    lastVisitId: "v",
    visitId: "v",
    vitalsId: null,
    hasPhoto: false,
    hasFace: false,
    tags: [],
    registrationRemarks: null,
  };

  it("is empty when the patient is as submitted", () => {
    expect(registrationCorrections(sent, created)).toEqual({});
  });

  it("lists what was edited since the patient was first saved", () => {
    expect(
      registrationCorrections(
        {
          ...sent,
          name: "Alice Tang",
          contactNo: "012",
          hasBS2Card: true,
          dateOfBirth: "2000-01-03T00:00:00.000Z",
          registrationRemarks: "Deaf",
        },
        { ...created, identificationNumber: "S1" },
      ),
    ).toEqual({
      name: "Alice Tang",
      identificationNumber: "",
      contactNo: "012",
      hasBS2Card: true,
      dateOfBirth: "2000-01-03T00:00:00.000Z",
      registrationRemarks: "Deaf",
    });
  });
});
