/**
 * Low-vision checks (counting fingers, hand movement, light perception) recorded
 * as independent yes/no answers per acuity reading. Mirrors upstream's
 * `lowVision.ts` and the API's `EyesightRules`, so the optimistic copy of an
 * offline save matches what the server will store.
 */

export const ACUITY_FIELDS = [
  "rightEyeDegree",
  "leftEyeDegree",
  "rightEyeDegreeAfterGlasses",
  "leftEyeDegreeAfterGlasses",
] as const;
export type AcuityField = (typeof ACUITY_FIELDS)[number];

export type LowVisionAnswers = {
  fingers: boolean | null;
  hand: boolean | null;
  light: boolean | null;
};
export type LowVisionResults = Partial<Record<AcuityField, LowVisionAnswers | null>>;

/** The three checks in the order they are asked, with their labels. */
export const LOW_VISION_CHECKS = [
  { key: "fingers", title: "Counting fingers", short: "CF" },
  { key: "hand", title: "Hand movement", short: "HM" },
  { key: "light", title: "Light perception", short: "LP" },
] as const satisfies readonly { key: keyof LowVisionAnswers; title: string; short: string }[];

export const BLANK_LOW_VISION: LowVisionAnswers = { fingers: null, hand: null, light: null };

/** The acuity notation the answers stand for: CF, else HM, else LP, else NLP; "" when nothing is known. */
export function lowVisionAcuity(answers: LowVisionAnswers): string {
  if (answers.fingers === true)
    return "CF";
  if (answers.hand === true)
    return "HM";
  if (answers.light === true)
    return "LP";
  return answers.light === false ? "NLP" : "";
}

/** Answers for a record saved before they existed: legacy codes record the completed checks only. */
export function legacyLowVisionAnswers(acuity: string | null | undefined): LowVisionAnswers {
  switch ((acuity ?? "").trim().toUpperCase()) {
    case "CF":
      return { fingers: true, hand: null, light: null };
    case "HM":
      return { fingers: false, hand: true, light: null };
    case "LP":
      return { fingers: false, hand: false, light: true };
    case "NLP":
      return { fingers: false, hand: false, light: false };
    default:
      return { ...BLANK_LOW_VISION };
  }
}

/** 6/60 and 6/120 chart readings (with an optional +/-N) require all three checks. */
export const LOW_VISION_SNELLEN_PATTERN = "^6/(60|120)([+-][0-9]{1,2})?$";
export function needsLowVisionChecks(value: string | null | undefined): boolean {
  return new RegExp(LOW_VISION_SNELLEN_PATTERN, "i").test((value ?? "").trim());
}

const asAnswer = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);

/**
 * A response's or draft's `lowVisionResults` as a clean object: only the four known
 * readings, each null or three booleans-or-null. Anything missing (records cached or
 * queued before the field existed), null or malformed gives `{}` / null entries.
 */
export function normalizeLowVisionResults(raw: unknown): LowVisionResults {
  const out: LowVisionResults = {};
  if (!raw || typeof raw !== "object")
    return out;
  for (const field of ACUITY_FIELDS) {
    const answers = (raw as Record<string, unknown>)[field];
    if (answers && typeof answers === "object") {
      const a = answers as Record<string, unknown>;
      out[field] = { fingers: asAnswer(a.fingers), hand: asAnswer(a.hand), light: asAnswer(a.light) };
    }
  }
  return out;
}

/** The answers shown for one reading: the recorded ones, else those its legacy code implies. */
export function answersFor(
  results: LowVisionResults | null | undefined,
  field: AcuityField,
  acuity: string | null | undefined,
): LowVisionAnswers {
  return results?.[field] ?? legacyLowVisionAnswers(acuity);
}

type Readings = Partial<Record<AcuityField, string | null | undefined>>;

/**
 * What a save does to the four acuity readings and their answers, applied as the
 * API does: a reading sent with answers is stored as the acuity the answers stand
 * for (a 6/60 or 6/120 chart reading is kept, with the answers alongside); answers
 * sent without a reading do the same against the stored one; a reading sent
 * without answers clears that reading's answers; other readings and answers are kept.
 * `sent` holds the readings as sent (null/undefined: not sent; blank: cleared).
 */
export function applyLowVision(
  stored: Readings & { lowVisionResults?: unknown },
  sent: Readings,
  sentAnswers: unknown,
): { readings: Record<AcuityField, string | null>; lowVisionResults: LowVisionResults | null } {
  const results = normalizeLowVisionResults(stored.lowVisionResults);
  const answers = normalizeLowVisionResults(sentAnswers);
  const readings = {} as Record<AcuityField, string | null>;
  for (const field of ACUITY_FIELDS) {
    const storedReading = stored[field] ?? null;
    const raw = sent[field];
    const measured = raw == null ? null : raw.trim().toUpperCase() || null;
    const given = answers[field];
    if (given) {
      results[field] = { ...given };
      const reading = raw == null ? storedReading : measured;
      readings[field] = needsLowVisionChecks(reading) ? reading : lowVisionAcuity(given) || null;
    }
    else if (raw == null) {
      readings[field] = storedReading;
    }
    else {
      delete results[field];
      readings[field] = measured;
    }
  }
  const empty = ACUITY_FIELDS.every(field => !results[field]);
  return { readings, lowVisionResults: empty ? null : results };
}

/** The `lowVisionResults` request body for a save: the four readings' answers, nothing else. */
export function lowVisionRequest(results: LowVisionResults | null | undefined): LowVisionResults | undefined {
  const clean = normalizeLowVisionResults(results);
  return ACUITY_FIELDS.some(field => clean[field]) ? clean : undefined;
}

type SummaryEyesight = (Readings & {
  rightEyePinhole?: string | null;
  leftEyePinhole?: string | null;
  lowVisionResults?: unknown;
}) | null | undefined;

/**
 * Eyes to flag on the consult summary. A reading with recorded answers is judged by
 * its answers (a failed check is listed on its own, and the reading itself is not
 * read as HM/NLP); otherwise by its code, as before. The pinhole is always read by its code.
 */
export function lowVisionFindings(eyesight: SummaryEyesight): { nlp: string[]; hm: string[]; noCf: string[]; noHm: string[] } {
  const found = { nlp: [] as string[], hm: [] as string[], noCf: [] as string[], noHm: [] as string[] };
  if (!eyesight)
    return found;
  const results = normalizeLowVisionResults(eyesight.lowVisionResults);
  const code = (value?: string | null) => value?.trim().toUpperCase();
  for (const side of ["right", "left"] as const) {
    const label = side === "right" ? "Right eye" : "Left eye";
    const fields = [`${side}EyeDegree`, `${side}EyeDegreeAfterGlasses`] as const;
    const answers = fields.map(field => results[field]);
    const readings = [
      ...fields.map(field => (results[field] ? null : eyesight[field])),
      eyesight[`${side}EyePinhole` as const],
    ].map(code);
    if (answers.some(a => a?.light === false) || readings.includes("NLP"))
      found.nlp.push(label);
    if (readings.includes("HM"))
      found.hm.push(label);
    if (answers.some(a => a?.fingers === false))
      found.noCf.push(label);
    if (answers.some(a => a?.hand === false))
      found.noHm.push(label);
  }
  return found;
}
