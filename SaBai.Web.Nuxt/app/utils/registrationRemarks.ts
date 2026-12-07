/** Longest registration remark the API accepts (it answers 400 over this). */
export const REGISTRATION_REMARKS_MAX_LENGTH = 2000

/** The remark as sent: trimmed, and null when blank (so it is left off the request). */
export function normalizeRegistrationRemarks(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/**
 * The remark of a visit for display. Visits cached before the field existed
 * have none, which reads the same as a blank remark.
 */
export function registrationRemarksOf(visit: { registrationRemarks?: string | null } | null | undefined): string | null {
  return normalizeRegistrationRemarks(visit?.registrationRemarks)
}
