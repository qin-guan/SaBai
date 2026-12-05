namespace SaBai.API.Endpoints.Auth.Users.BulkCreate.Post;

/// <summary>The created accounts, in the order they were sent.</summary>
public sealed record Response(IReadOnlyList<UserResponse> Users);
