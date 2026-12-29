import { apiTransport } from "~/offline/transport";

/**
 * Shared configuration passed to every @sabai/sdk call.
 *
 * The generated SDK has no configurable client instance, so `baseURL` is
 * spread into each call. Requests go to this app's own server under `/api`,
 * which proxies them to SaBai.API (server/api/[...path].ts), so the API never
 * has to be reachable from the browser. Being same-origin, the browser sends
 * the API's HttpOnly session cookie by itself: no token is handled in JS.
 *
 * `transport` is the one place every call passes through: it times requests
 * out, reports whether the API was reached, records the server's clock and
 * applies offline-replay headers (app/offline/transport.ts).
 */
export const apiConfig = {
  baseURL: "/api",
  credentials: "same-origin" as const,
  transport: apiTransport,
};

/**
 * Query keys. Prefix-based so related data can be invalidated together
 * (e.g. invalidating ["patients"] refreshes the list, details and visits).
 */
export const queryKeys = {
  currentUser: () => ["auth", "me"] as const,
  twoFactor: () => ["auth", "two-factor"] as const,
  pushConfig: () => ["push", "config"] as const,
  staffUsers: () => ["staff-users"] as const,
  staffRoles: () => ["staff-roles"] as const,
  auditLog: () => ["audit-log"] as const,
  feedback: () => ["feedback"] as const,
  analyticsDaily: (query: object) => ["analytics", "daily", query] as const,
  analyticsMedications: (query: object) => ["analytics", "medications", query] as const,
  analyticsDentalTreatments: (query: object) => ["analytics", "dental-treatments", query] as const,
  faceReindex: () => ["face-reindex"] as const,
  patients: () => ["patients"] as const,
  patientsList: () => ["patients", "list"] as const,
  patientsWithLatestVisit: () => ["patients", "with-latest-visit"] as const,
  patient: (id: string | number) => ["patients", "detail", id] as const,
  patientVisits: (id: string | number) => ["patients", "visits", id] as const,
  /** Under `patients()` so saving a station record (which invalidates it) refreshes the flowsheet too. */
  patientVitals: (patientId: string | number) => ["patients", "vitals", patientId] as const,
  patientPhoto: (id: string | number) => ["patient-photo", id] as const,
  deletedPatients: () => ["deleted-patients"] as const,
  faceSearch: (image: string) => ["patient-face-search", image] as const,
  vitals: (visitId: string | number) => ["vitals", visitId] as const,
  eyesight: (visitId: string | number) => ["eyesight", visitId] as const,
  /** Child vitals and the puberty assessment hang off the vitals record, not the visit. */
  childVitals: (vitalsId: string | number) => ["child-vitals", vitalsId] as const,
  puberty: (vitalsId: string | number) => ["puberty", vitalsId] as const,
  consults: (visitId: string | number) => ["consults", visitId] as const,
  consult: (id: string | number) => ["consult", id] as const,
  dental: (visitId: string | number) => ["dental", visitId] as const,
  patientFiles: (patientId: string | number) => ["patient-files", patientId] as const,
  dentalAttachments: (visitId: string | number) => ["dental-attachments", visitId] as const,
  /** Under `villageCodes()` so the live "village-codes" refresh (which covers clinic settings) reloads it. */
  clinicSettings: () => ["village-codes", "clinic-settings"] as const,
  villageCodes: () => ["village-codes"] as const,
  villageCodesList: (includeHidden: boolean) => ["village-codes", includeHidden] as const,
  medicationStock: () => ["medication-stock"] as const,
  /** Under `medicationStock()`, so refreshing the stock list refreshes what can be ordered too. */
  medicationAvailability: () => ["medication-stock", "by-ingredient"] as const,
  /** A batch's change log; not under `medicationStock()` so list refreshes do not refetch every open log. */
  stockChanges: (stockId: string) => ["stock-changes", stockId] as const,
  stockChangesList: (stockId: string, dispensedOnly: boolean) => ["stock-changes", stockId, dispensedOnly] as const,
  medicationBrands: () => ["medication-brands"] as const,
  medicationBrandsWithIngredient: () => ["medication-brands", "with-ingredient"] as const,
  medicationIngredients: () => ["medication-ingredients"] as const,
  broadcasts: () => ["broadcasts"] as const,
  /** The signed-in user's own notifications (the chat window's "For you" tab). */
  notifications: () => ["notifications"] as const,
  referrals: () => ["referrals"] as const,
  referral: (id: string | number) => ["referrals", id] as const,
  referralsByConsult: (consultId: string | number) => ["referrals", "consult", consultId] as const,
  dentalReferrals: (visitId: string | number) => ["referrals", "dental", visitId] as const,
  referralPartners: () => ["referral-partners"] as const,
  referralRuns: () => ["referral-runs"] as const,
  pnLedger: () => ["pn-ledger"] as const,
  tags: () => ["tags"] as const,
  orders: () => ["orders"] as const,
  ordersList: (status?: string) => status ? (["orders", "list", status] as const) : (["orders", "list"] as const),
  orderAllocationOptions: (orderId: string) => ["order-allocation-options", orderId] as const,
  pharmacyOrders: () => ["pharmacy-orders"] as const,
  medicationHistory: (brandId: string | number) => ["medication-history", brandId] as const,
};

/** True for a data URL that holds an image with some content (not the `data:,` of a failed canvas). */
export function isImageDataUrl(dataUrl: string): boolean {
  return /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]/i.test(dataUrl);
}

/**
 * Converts a captured data URL (e.g. from the webcam) into a `File` for multipart upload.
 *
 * Decoded here rather than with `fetch(dataUrl)`, which in Safari can fail with "Load failed"
 * like a network request. Rejects for anything but an image with content: a canvas that Safari
 * could not draw gives `data:,`, which would otherwise be uploaded as an empty file.
 */
export async function dataUrlToFile(dataUrl: string, fileName = "patient"): Promise<File> {
  const blob = imageDataUrlToBlob(dataUrl);
  const extension = blob.type.split("/")[1]?.split("+")[0] ?? "jpg";
  const name = fileName.includes(".") ? fileName : `${fileName}.${extension}`;
  return new File([blob], name, { type: blob.type });
}

/**
 * Decodes an image data URL into a `Blob`, synchronously (for an optimistic cache edit, which
 * cannot wait). Throws like {@link dataUrlToFile} for anything but an image with content.
 */
export function imageDataUrlToBlob(dataUrl: string): Blob {
  if (!isImageDataUrl(dataUrl)) throw new Error("The photo couldn't be read. Take it again.");
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice("data:".length, dataUrl.indexOf(";")).toLowerCase();
  let binary: string;
  try {
    binary = atob(dataUrl.slice(comma + 1));
  }
  catch {
    throw new Error("The photo couldn't be read. Take it again.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}
