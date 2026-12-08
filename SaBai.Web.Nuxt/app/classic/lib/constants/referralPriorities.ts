import {
  saBaiAPIDomainReferralPriority,
  type SaBaiAPIDomainReferralPriorityKey,
} from "@sabai/sdk/types";

export type ReferralPriority = SaBaiAPIDomainReferralPriorityKey;

// Most urgent first.
export const REFERRAL_PRIORITIES = Object.values(
  saBaiAPIDomainReferralPriority,
);

export const REFERRAL_PRIORITY_LABELS: Record<ReferralPriority, string> = {
  Urgent: "Urgent",
  Early: "Early",
  Routine: "Routine",
};
