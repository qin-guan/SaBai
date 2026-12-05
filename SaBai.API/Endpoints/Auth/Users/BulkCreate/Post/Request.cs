namespace SaBai.API.Endpoints.Auth.Users.BulkCreate.Post;

/// <summary>Admin payload for provisioning several staff accounts at once.</summary>
public sealed record Request
{
    public const int MaxUsers = 200;

    /// <summary>The accounts to create. Either all of them are created or none.</summary>
    public required IReadOnlyList<Create.Post.Request> Users { get; init; }
}
