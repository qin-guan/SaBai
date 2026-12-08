import type { GuardiansContacted } from "~/classic/lib/constants/referralGuardiansContacted";
import type { ReferralServiceClass } from "~/classic/lib/constants/referralServiceClasses";
import { calculateAge } from "~/classic/lib/utils/patient";

export const ADULT_AGE = 18;
export const PN_ROLE = "pn";

export type BoothFormValues = {
  referredToId: string;
  classOfService: string;
  memberInChargeId: string;
  guardiansContacted: boolean;
  descriptionOfService: string;
  patientSummaryFromScreening: string;
  remarksAtBooth: string;
};

/** Adults (age on the day of the referral) are not asked about guardians. */
export function isAdultAt(dateOfBirth: string | Date, at: string | Date) {
  return calculateAge(dateOfBirth, new Date(at)) >= ADULT_AGE;
}

/** Request body for the booth update; blanks become null, text is trimmed. */
export function boothPayload(values: BoothFormValues, isAdult: boolean) {
  const text = (v: string) => v.trim() || null;
  const guardiansContacted: GuardiansContacted = isAdult
    ? "NotApplicable"
    : values.guardiansContacted
      ? "Yes"
      : "No";
  return {
    referredToId: values.referredToId || null,
    memberInChargeId: values.memberInChargeId || null,
    guardiansContacted,
    classOfService: (values.classOfService ||
      null) as ReferralServiceClass | null,
    descriptionOfService: text(values.descriptionOfService),
    patientSummaryFromScreening: text(values.patientSummaryFromScreening),
    remarksAtBooth: text(values.remarksAtBooth),
  };
}

/** Whether a staff member holds the PN role. */
export function hasPnRole(roles: readonly string[]) {
  return roles.some((r) => r.trim().toLowerCase() === PN_ROLE);
}
