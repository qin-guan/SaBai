import {
  saBaiAPIDomainReferralState,
  type SaBaiAPIDomainReferralStateKey,
} from "@sabai/sdk/types";

// Declaration order of the API's ReferralState enum, i.e. the referral lifecycle.
export const REFERRAL_STATES = Object.values(saBaiAPIDomainReferralState);

export type ReferralState = SaBaiAPIDomainReferralStateKey;

// States of a referral that is finished, whatever the result. Finished
// referrals no longer need a bus run.
export const COMPLETED_REFERRAL_STATES = [
  "Completed",
  "CompletedSuccess",
  "CompletedFailure",
] as const satisfies readonly ReferralState[];

export function isCompletedReferralState(state: ReferralState) {
  return (COMPLETED_REFERRAL_STATES as readonly ReferralState[]).includes(
    state,
  );
}
