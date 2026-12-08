import type { SaBaiAPIEndpointsReferralsGetResponse } from "@sabai/sdk/types";

export const GUARDIANS_NOT_APPLICABLE_TOOLTIP =
  "Not applicable as the patient is an adult.";

export type ReferralBooth = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  | "id"
  | "createdAt"
  | "patientDateOfBirth"
  | "referredToId"
  | "memberInChargeId"
  | "guardiansContacted"
  | "classOfService"
  | "descriptionOfService"
  | "patientSummaryFromScreening"
  | "remarksAtBooth"
>;
