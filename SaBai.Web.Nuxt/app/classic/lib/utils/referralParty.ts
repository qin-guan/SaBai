export type PartyFormValues = {
  memberOnRunId: string;
  presentAtReferralParty: boolean;
  referralPartyResults: string;
  followUp: boolean;
  doctorsUpdated: boolean;
};

/** Request body for the party update; blanks become null, text is trimmed. */
export function partyPayload(values: PartyFormValues) {
  return {
    memberOnRunId: values.memberOnRunId || null,
    presentAtReferralParty: values.presentAtReferralParty,
    referralPartyResults: values.referralPartyResults.trim() || null,
    followUp: values.followUp,
    doctorsUpdated: values.doctorsUpdated,
  };
}
