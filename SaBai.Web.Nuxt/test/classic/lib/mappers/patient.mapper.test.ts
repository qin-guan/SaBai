import {
  toRegistrationFormValues,
  toRegistrationPatch,
} from "~/classic/lib/mappers/patient.mapper";

const EMPTY = {
  registrationRemarks: null,
  scoliosis: null,
  pallor: null,
  voiceChange: null,
  voiceChangeAge: null,
  pubarche: null,
  pubarcheAge: null,
  menarche: null,
  menarcheAge: null,
  thelarche: null,
  thelarcheAge: null,
};

describe("toRegistrationFormValues", () => {
  it("turns nulls into blanks and ages into text", () => {
    const values = toRegistrationFormValues({
      ...EMPTY,
      voiceChange: true,
      voiceChangeAge: 9,
    });
    expect(values.registrationRemarks).toBe("");
    expect(values.scoliosis).toBe("");
    expect(values.voiceChange).toBe(true);
    expect(values.voiceChangeAge).toBe("9");
    expect(values.menarcheAge).toBe("");
  });

  it("reads free-text scoliosis as Yes/No", () => {
    expect(
      toRegistrationFormValues({ ...EMPTY, scoliosis: "abnormal" }).scoliosis,
    ).toBe("abnormal");
    expect(
      toRegistrationFormValues({ ...EMPTY, scoliosis: "Nil" }).scoliosis,
    ).toBe("normal");
    expect(
      toRegistrationFormValues({ ...EMPTY, scoliosis: "Mild left curve" })
        .scoliosis,
    ).toBe("abnormal");
  });
});

describe("toRegistrationPatch", () => {
  const initial = toRegistrationFormValues({
    ...EMPTY,
    scoliosis: "Mild curve",
  });

  it("is empty when nothing changed", () => {
    expect(
      toRegistrationPatch(initial, initial, {
        gender: "male",
        pediatric: true,
      }),
    ).toEqual({});
  });

  it("only sends remarks for an adult", () => {
    const values = { ...initial, registrationRemarks: "x", pallor: true };
    expect(
      toRegistrationPatch(values, initial, {
        gender: "male",
        pediatric: false,
      }),
    ).toEqual({ registrationRemarks: "x" });
  });

  it("keeps an unchanged free-text scoliosis out of the patch", () => {
    const values = { ...initial, pallor: false };
    expect(
      toRegistrationPatch(values, initial, { gender: "male", pediatric: true }),
    ).toEqual({ pallor: false });
  });

  it("sends milestones of the gender only", () => {
    const values = {
      ...initial,
      voiceChange: true,
      voiceChangeAge: "10",
      menarche: true,
      menarcheAge: "11",
    };
    expect(
      toRegistrationPatch(values, initial, { gender: "male", pediatric: true }),
    ).toEqual({ voiceChange: true, voiceChangeAge: 10 });
  });
});
