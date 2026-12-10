using Microsoft.AspNetCore.Identity;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Telemetry;

namespace SaBai.API.Endpoints.Auth;

/// <summary>
/// Result of a sign-in step. On success the session cookie is set and <c>User</c> is
/// returned. When the account has two-factor on, <c>RequiresTwoFactor</c> is true and
/// the client must finish with <c>POST /auth/login/two-factor</c> (or a recovery code).
/// </summary>
public sealed record SignInResponse(bool RequiresTwoFactor, UserResponse? User)
{
    public static async Task<SignInResponse> FromAsync(
        SignInResult result,
        StaffUser user,
        UserManager<StaffUser> users,
        AppDbContext db,
        AuditTrail audit,
        string method,
        CancellationToken ct
    )
    {
        if (result.Succeeded)
        {
            await audit.RecordAsync(AuditAction.SignedIn, user, details: method, ct: ct);
            SaBaiMetrics.AuthSignIn("succeeded");
            return new SignInResponse(false, await UserResponse.FromAsync(user, users, db, ct));
        }

        if (result.RequiresTwoFactor)
        {
            SaBaiMetrics.AuthSignIn("requires_two_factor");
            return new SignInResponse(true, null);
        }

        if (result.IsLockedOut)
        {
            await audit.RecordAsync(
                AuditAction.SignInFailed,
                user,
                details: $"{method}: account locked",
                ct: ct
            );
            SaBaiMetrics.AuthSignIn("locked_out");
            throw new ForbiddenException(
                "This account is locked. Try again later or ask an admin to unlock it."
            );
        }

        await audit.RecordAsync(
            AuditAction.SignInFailed,
            user,
            details: result.IsNotAllowed ? $"{method}: not allowed" : $"{method}: rejected",
            ct: ct
        );
        SaBaiMetrics.AuthSignIn("failed");
        throw new AuthRejectedException();
    }
}
