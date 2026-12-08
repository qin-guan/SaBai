import type { SaBaiAPIDomainReferralKindKey } from "@sabai/sdk/types";

/**
 * Marks a dental referral. Medical referrals are the default, so they get no
 * badge and the list stays quiet.
 */
export function ReferralKindBadge({
  kind,
}: {
  kind: SaBaiAPIDomainReferralKindKey;
}) {
  if (kind !== "Dental") return null;
  return (
    <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200">
      Dental
    </span>
  );
}
