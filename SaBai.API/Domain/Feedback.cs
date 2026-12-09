namespace SaBai.API.Domain;

/// <summary>
/// A staff member's optional rating of something they just did in the app (saving vitals,
/// dispensing an order…), with an optional comment. About the software, never about a patient.
/// </summary>
public sealed class Feedback
{
    public const int MinRating = 1;
    public const int MaxRating = 5;
    public const int MaxActionLength = 64;
    public const int MaxCommentLength = 1000;

    /// <summary>Chosen by the device, so a rating sent twice (a retry) is stored once.</summary>
    public Guid Id { get; set; }

    /// <summary>What was just done, e.g. <c>vitals.save</c>.</summary>
    public required string Action { get; set; }

    /// <summary>1 (hard) to 5 (easy).</summary>
    public int Rating { get; set; }

    public string? Comment { get; set; }

    public Guid StaffUserId { get; set; }

    public string? CreatedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
