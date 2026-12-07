namespace SaBai.API.Endpoints.Referrals.UpdateRun.Patch;

/// <param name="ReferralRunId">The run to schedule the referral on, or null to unschedule it.</param>
public sealed record Request(Guid Id, Guid? ReferralRunId);
