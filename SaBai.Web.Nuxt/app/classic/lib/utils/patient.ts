import { formatPatientName } from "~/utils/patient";

/**
 * Formats a patient id as a zero-padded, 4-digit string, e.g. 12 → "0012".
 */
export function formatPatientId(id: number) {
  return id.toString().padStart(4, "0");
}

/**
 * Builds the display code for a patient, for example "PC0012". Falls back to the
 * zero-padded id alone when the patient has no village (no visits yet).
 */
export function formatPatientCode(villageCode: string | null, id: number) {
  return `${villageCode ?? ""}${formatPatientId(id)}`;
}

/**
 * Name with the patient's display ID for display, e.g. "Alice Tan (PC0012)".
 * Use wherever a patient is identified by name so similar names stay
 * distinguishable. `displayId` is the API's `displayId` (village code + number);
 * when it is not known yet, the name is returned alone.
 */
export function formatPatientNameWithId(
  displayId: string | null | undefined,
  name: string,
) {
  const displayName = formatPatientName(name);
  return displayId ? `${displayName} (${displayId})` : displayName;
}

/**
 * Age in whole years on a given date (today by default).
 * @param asOf - Date to measure the age at, e.g. the date a referral was made.
 */
export function calculateAge(
  dateOfBirth: Date | string,
  asOf: Date = new Date(),
) {
  const birthDate = new Date(dateOfBirth);
  const now = new Date(asOf);

  let age = now.getFullYear() - birthDate.getFullYear();
  const monthDifference = now.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && now.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age;
}

/**
 * Formats a Date/ISO value into the yyyy-MM-dd string a native date input expects.
 * Returns an empty string for invalid dates.
 */
export function toDateInputValue(dateOfBirth: Date | string) {
  const date = new Date(dateOfBirth);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}
