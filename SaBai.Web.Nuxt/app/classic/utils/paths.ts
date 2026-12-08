/**
 * Routes of the old design. Same as SaBai.Web's utils/paths.ts, under the
 * /classic prefix the old design lives at in this app.
 */
export const CLASSIC_BASE = "/classic";

export const paths = {
  home: () => CLASSIC_BASE,
  login: () => `${CLASSIC_BASE}/login`,
  patient: () => `${CLASSIC_BASE}/patient`,
  patientDetail: (patientId: string) => `${CLASSIC_BASE}/patient/${patientId}`,
  scanFace: () => `${CLASSIC_BASE}/scan-face`,
  vitals: () => `${CLASSIC_BASE}/vitals`,
  vitalsDetail: (patientId: string) => `${CLASSIC_BASE}/vitals/${patientId}`,
  vision: () => `${CLASSIC_BASE}/vision`,
  visionUpdateGlasses: (patientId: string) =>
    `${CLASSIC_BASE}/vision/update-glasses/${patientId}`,
  dental: () => `${CLASSIC_BASE}/dental`,
  dentalDetail: (patientId: string) => `${CLASSIC_BASE}/dental/${patientId}`,
  consults: () => `${CLASSIC_BASE}/consults`,
  consultsDetail: (patientId: string) => `${CLASSIC_BASE}/consults/${patientId}`,
  consultPdf: (consultId: string) => `/api/consults/${consultId}/pdf`,
  referrals: () => `${CLASSIC_BASE}/referrals`,
  referralsDetail: (referralId: string) => `${CLASSIC_BASE}/referrals/${referralId}`,
  medicationStock: () => `${CLASSIC_BASE}/medication-stock`,
  medicationBrands: () => `${CLASSIC_BASE}/medication-brands`,
  medicationActiveIngredients: () => `${CLASSIC_BASE}/medication-active-ingredients`,
  orders: () => `${CLASSIC_BASE}/orders`,
  notifications: () => `${CLASSIC_BASE}/notifications`,
  settings: () => `${CLASSIC_BASE}/settings`,
  settingsVillageCodes: () => `${CLASSIC_BASE}/settings/village-codes`,
  settingsReferralPartners: () => `${CLASSIC_BASE}/settings/referral-partners`,
  settingsReferralRuns: () => `${CLASSIC_BASE}/settings/referral-runs`,
};
