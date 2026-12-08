import { z } from "zod";
import { cleanKhmerText, normalizeKhmerDigits } from "./khmer";
import type { LowVisionResults } from "./lowVision";

/**
 * Validation primitives for eyesight fields.
 *
 * Per clinic SOP: Snellen fractions 6/6..6/120 (clinic tumbling-E chart) with an
 * optional "-N" suffix for letters missed on the line (e.g. "6/9-3") or "+N" for
 * letters read on the next line (e.g. "6/9+2"). Also the
 * low-vision codes CF (counting fingers), HM (hand movement), LP (light
 * perception), NLP (no light perception).
 *
 * 6/7.5 and 6/15 are also accepted — they appear in the old db.
 */
const ACUITY_PATTERN = "6\\/(7\\.5|6|9|12|15|18|24|36|60|120)([+-]\\d{1,2})?|CF|HM|LP|NLP";

/** Visual acuity (degree) fields. Case-insensitive. */
export const VISUAL_ACUITY_REGEX = new RegExp(`^(${ACUITY_PATTERN})$`, "i");

/** Pinhole fields: acuity values plus "NI" (no improvement). Case-insensitive. */
export const PINHOLE_REGEX = new RegExp(`^(${ACUITY_PATTERN}|NI)$`, "i");

// Optional, trimmed string field; empty string means "not recorded". Khmer digits (៦/៩) are normalized to ASCII.
const optionalField = (regex: RegExp, message: string) =>
  z
    .string()
    .transform(v => normalizeKhmerDigits(cleanKhmerText(v)))
    .pipe(z.string().regex(regex, message).toUpperCase().or(z.literal("")))
    .optional();

export const visualAcuitySchema = optionalField(
  VISUAL_ACUITY_REGEX,
  "Use VA notation (e.g. 6/9, 6/9-3, 6/120) or CF, HM, LP, NLP",
);

export const pinholeSchema = optionalField(
  PINHOLE_REGEX,
  "Use VA notation (e.g. 6/9, 6/9-3, 6/120), CF, HM, LP, NLP or NI",
);

/** Returns the first validation message for `value`, or null when valid. */
export function schemaError(schema: z.ZodType, value: unknown): string | null {
  const result = schema.safeParse(value ?? "");
  return result.success ? null : (result.error.issues[0]?.message ?? "Check this value.");
}

export type EyesightFormValues = {
  rightEyeDegreeAfterGlasses: string;
  leftEyeDegreeAfterGlasses: string;
  leftEyeDegree: string;
  rightEyeDegree: string;
  leftEyePinhole: string;
  rightEyePinhole: string;
  leftAstigmatism: string;
  rightAstigmatism: string;
  leftPrescribedGlassesDegree: string;
  rightPrescribedGlassesDegree: string;
  comments: string;
  /** Low-vision answers per acuity reading; a reading without answers has no entry. */
  lowVisionResults: LowVisionResults;
};

export const BLANK_EYESIGHT: EyesightFormValues = {
  rightEyeDegreeAfterGlasses: "",
  leftEyeDegreeAfterGlasses: "",
  leftEyeDegree: "",
  rightEyeDegree: "",
  leftEyePinhole: "",
  rightEyePinhole: "",
  leftAstigmatism: "",
  rightAstigmatism: "",
  leftPrescribedGlassesDegree: "",
  rightPrescribedGlassesDegree: "",
  comments: "",
  lowVisionResults: {},
};

type EyeReadings = {
  leftEyeDegree?: string | null;
  rightEyeDegree?: string | null;
  leftEyePinhole?: string | null;
  rightEyePinhole?: string | null;
  leftEyeDegreeAfterGlasses?: string | null;
  rightEyeDegreeAfterGlasses?: string | null;
};

/**
 * Eyes whose recorded reading (unaided, pinhole or after glasses) is `code`, as "Right eye" /
 * "Left eye". Used to flag NLP (no light perception) and HM (hand movement
 * only) findings on the consult summary.
 */
export function eyesWithReading(eyesight: EyeReadings | null | undefined, code: "NLP" | "HM"): string[] {
  if (!eyesight)
    return [];
  const is = (value?: string | null) => value?.trim().toUpperCase() === code;
  const eyes: string[] = [];
  if (is(eyesight.rightEyeDegree) || is(eyesight.rightEyePinhole) || is(eyesight.rightEyeDegreeAfterGlasses))
    eyes.push("Right eye");
  if (is(eyesight.leftEyeDegree) || is(eyesight.leftEyePinhole) || is(eyesight.leftEyeDegreeAfterGlasses))
    eyes.push("Left eye");
  return eyes;
}
