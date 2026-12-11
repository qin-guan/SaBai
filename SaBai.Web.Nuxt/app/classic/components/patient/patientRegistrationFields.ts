import { PEDIATRIC_AGE_THRESHOLD } from "~/classic/lib/constants/puberty";
import { calculateAge } from "~/classic/lib/utils/patient";

export const yesNoOptions = [
  { label: "Yes", value: true },
  { label: "No", value: false },
];

/** Whether a date of birth (yyyy-MM-dd) makes the patient a child. */
export function isPediatricDob(dateOfBirth: string | undefined) {
  if (!dateOfBirth) return false;
  // "T00:00:00" reads the day as local time; a bare date is UTC midnight, which
  // is wrong around the 18th birthday west of UTC.
  const age = calculateAge(new Date(`${dateOfBirth}T00:00:00`));
  return Number.isFinite(age) && age <= PEDIATRIC_AGE_THRESHOLD;
}
