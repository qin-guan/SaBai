import type { SaBaiAPIEndpointsReferralsListByConsultGetResponse as DentalReferral } from "@sabai/sdk/types";
import type { ReferralPriority } from "~/classic/lib/constants/referralPriorities";
import { REFERRED_FOR } from "./dentalOptions";

export const OTHER = "Other";
export const REASON_MAX = 2000;
export const NOTES_MAX = 2000;
export const FACILITY_MAX = 255;

export type Draft = {
  /** One of the REFERRED_FOR values, or "" when none is chosen yet. */
  reason: string;
  /** The reason typed in when `reason` is "Other". */
  otherReason: string;
  priority: ReferralPriority | "";
  notes: string;
  facility: string;
};

export const EMPTY_DRAFT: Draft = {
  reason: "",
  otherReason: "",
  priority: "",
  notes: "",
  facility: "",
};

/** The reason text of a saved referral as the chips show it; unknown text is "Other". */
export function draftFromReferral(referral: DentalReferral): Draft {
  const preset = REFERRED_FOR.find(
    (option) =>
      option.value !== OTHER &&
      option.value.toLowerCase() === referral.referredFor.toLowerCase(),
  );
  return {
    reason: preset ? preset.value : OTHER,
    otherReason: preset
      ? ""
      : referral.referredFor.toLowerCase() === OTHER.toLowerCase()
        ? ""
        : referral.referredFor,
    priority: referral.priority ?? "",
    notes: referral.referralNotes ?? "",
    facility: referral.recommendedFacility ?? "",
  };
}

/** What the API takes: the chosen reason, or what was typed for "Other". */
export function referredForText(draft: Draft) {
  return draft.reason === OTHER
    ? draft.otherReason.trim() || OTHER
    : draft.reason;
}
