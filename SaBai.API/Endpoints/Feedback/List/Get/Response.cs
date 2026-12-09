namespace SaBai.API.Endpoints.Feedback.List.Get;

/// <param name="Action">What was rated, e.g. <c>vitals.save</c>.</param>
/// <param name="Average">Mean rating, 1 (hard) to 5 (easy), to one decimal place.</param>
/// <param name="ByRating">How many gave each rating: five counts, for 1 to 5.</param>
/// <param name="Comments">How many ratings came with a comment.</param>
public sealed record ActionSummary(
    string Action,
    int Count,
    decimal Average,
    List<int> ByRating,
    int Comments
);

public sealed record Entry(
    Guid Id,
    string Action,
    int Rating,
    string? Comment,
    string? CreatedBy,
    DateTimeOffset CreatedAt
);

/// <param name="Actions">One summary per action rated, the lowest average first.</param>
/// <param name="Entries">The newest ratings, newest first.</param>
public sealed record Response(int Total, List<ActionSummary> Actions, List<Entry> Entries);
