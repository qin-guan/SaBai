using System.ComponentModel;

namespace SaBai.API.Endpoints.VillageCodes.List.Get;

// Cached in HybridCache and never changed once built: kept as is instead of copied per read.
/// <summary>Village codes, newest first. Hidden codes are omitted unless requested.</summary>
[ImmutableObject(true)]
public sealed record Response(IReadOnlyList<Item> VillageCodes);

/// <summary>A village code.</summary>
public sealed record Item(
    Guid Id,
    string Code,
    string Name,
    string ColorHex,
    bool IsVisible,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);
