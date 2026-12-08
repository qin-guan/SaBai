using System.ComponentModel;

namespace SaBai.API.Endpoints.Tags.List.Get;

// Cached in HybridCache and never changed once built: kept as is instead of copied per read.
/// <summary>Distinct freeform tag names ordered alphabetically.</summary>
[ImmutableObject(true)]
public sealed record Response(IReadOnlyList<string> Tags);
