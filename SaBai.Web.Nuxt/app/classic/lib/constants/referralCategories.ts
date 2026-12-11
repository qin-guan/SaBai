import type { DropdownOption } from "~/classic/components/interactive/RHF/types";

/** What a consult can refer the patient for. "Not Referred" means no referral. */
export const REFERRAL_CATEGORIES = [
  "Not Referred",
  "Diagnostic",
  "Acute",
  "Chronic",
  "AdvancedVision",
  "Others",
] as const;

export type ReferralCategory = (typeof REFERRAL_CATEGORIES)[number];

export const NOT_REFERRED: ReferralCategory = "Not Referred";

export const REFERRAL_CATEGORY_OPTIONS: DropdownOption[] =
  REFERRAL_CATEGORIES.map((category) => ({
    label:
      category === "AdvancedVision"
        ? "AdvancedVision [Within clinic]"
        : category,
    value: category,
  }));

/** What a referral started from a saved consult can be for ("Not Referred" is not one). */
export const REFERRAL_TYPE_OPTIONS: DropdownOption[] =
  REFERRAL_CATEGORY_OPTIONS.filter((option) => option.value !== NOT_REFERRED);

/** The API stores a referral summary in a varchar(255). */
export const REFERRAL_SUMMARY_MAX_LENGTH = 255;

/** True when a consult's `referredFor` means a referral was made. */
export function isReferred(referredFor: string | null | undefined): boolean {
  return !!referredFor && referredFor !== NOT_REFERRED;
}
