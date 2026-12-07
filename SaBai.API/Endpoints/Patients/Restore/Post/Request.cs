namespace SaBai.API.Endpoints.Patients.Restore.Post;

/// <summary>Identifies a deleted patient to restore.</summary>
public sealed record Request
{
    public Guid Id { get; init; }
}
