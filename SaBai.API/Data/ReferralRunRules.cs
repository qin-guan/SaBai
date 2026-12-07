using Microsoft.EntityFrameworkCore;
using Npgsql;
using SaBai.API.Domain;

namespace SaBai.API.Data;

/// <summary>Rules shared by the referral run endpoints and the endpoints that schedule a referral on a run.</summary>
public static class ReferralRunRules
{
    public const string PastDateMessage = "Run date cannot be in the past.";

    public const string DuplicateMessage = "A run already exists at this date and time.";

    /// <summary>The clinic's local day, which run dates are written in.</summary>
    public static DateOnly Today() => DateOnly.FromDateTime(ClinicNow().DateTime);

    private static DateTimeOffset ClinicNow()
    {
        try
        {
            return TimeZoneInfo.ConvertTime(
                DateTimeOffset.UtcNow,
                TimeZoneInfo.FindSystemTimeZoneById("Asia/Phnom_Penh")
            );
        }
        catch (TimeZoneNotFoundException)
        {
            return DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7));
        }
    }

    /// <summary>
    /// A run may stay on a past day (so one that has already left can still be deactivated),
    /// but no run can be added on, or moved to, a past day.
    /// </summary>
    public static bool IsAllowedDate(DateOnly date, DateOnly? savedDate = null) =>
        date == savedDate || date >= Today();

    /// <summary>
    /// The run a referral is being scheduled on must exist (400 otherwise) and be accepting
    /// new referrals (409 otherwise).
    /// </summary>
    public static async Task EnsureAcceptingAsync(AppDbContext db, Guid runId, CancellationToken ct)
    {
        var run = await db
            .ReferralRuns.AsNoTracking()
            .Where(x => x.Id == runId)
            .Select(x => new { x.IsAcceptingNewReferrals })
            .FirstOrDefaultAsync(ct);
        if (run is null)
        {
            throw new BadRequestException("Referral run was not found.");
        }

        if (!run.IsAcceptingNewReferrals)
        {
            throw new ConflictException("This referral run is not accepting new referrals.");
        }
    }

    public static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
}
