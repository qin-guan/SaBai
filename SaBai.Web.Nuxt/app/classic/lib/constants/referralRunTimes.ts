// Times a bus run leaves on each clinic day, as local "HH:MM". "Add clinic day"
// creates one run at each of these (the API's ReferralRun.DefaultTimes).
export const DEFAULT_REFERRAL_RUN_TIMES = ["09:00", "13:00"] as const;
