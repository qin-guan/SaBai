export const REFERRAL_VIEWS = [
  { value: "list", label: "List" },
  { value: "runs", label: "By bus run" },
] as const;

export type ReferralView = (typeof REFERRAL_VIEWS)[number]["value"];
