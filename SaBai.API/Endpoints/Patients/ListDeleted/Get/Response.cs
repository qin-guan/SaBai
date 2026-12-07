namespace SaBai.API.Endpoints.Patients.ListDeleted.Get;

/// <summary>Deleted patients, most recently deleted first.</summary>
public sealed record Response(IReadOnlyList<Item> Patients);

/// <summary>A deleted patient.</summary>
public sealed record Item(
    Guid Id,
    string Name,
    string DisplayId,
    string? VillageCode,
    DateTimeOffset? DeletedAt
);
