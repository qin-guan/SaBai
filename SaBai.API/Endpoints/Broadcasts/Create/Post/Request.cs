using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Broadcasts.Create.Post;

/// <summary>
/// New unpublished broadcast. Severity defaults to info. Body may be left out: a one-line
/// chat message is all title.
/// </summary>
public sealed record Request
{
    public required string Title { get; init; }

    public string? Body { get; init; }

    public BroadcastSeverity Severity { get; init; } = BroadcastSeverity.Info;
}
