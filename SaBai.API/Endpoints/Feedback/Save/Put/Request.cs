namespace SaBai.API.Endpoints.Feedback.Save.Put;

/// <summary>A rating of something just done in the app, with an optional comment.</summary>
public sealed record Request
{
    /// <summary>Chosen by the device. Sending the same id again updates that rating (to add the comment).</summary>
    public Guid Id { get; init; }

    /// <summary>What was just done, e.g. <c>vitals.save</c>: lowercase letters, digits, dots and dashes.</summary>
    public required string Action { get; init; }

    /// <summary>1 (hard) to 5 (easy).</summary>
    public int Rating { get; init; }

    /// <summary>Optional. About the app, not about a patient.</summary>
    public string? Comment { get; init; }
}
