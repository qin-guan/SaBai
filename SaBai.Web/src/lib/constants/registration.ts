/** Maximum length of the registration remarks the API accepts (400 over). */
export const REGISTRATION_REMARKS_MAX_LENGTH = 2000;

/** Trims remarks; blank becomes undefined so the field is omitted from payloads. */
export function normalizeRegistrationRemarks(
  value: string | null | undefined,
): string | undefined {
  return value?.trim() || undefined;
}
