namespace SaBai.API.Endpoints.ClinicSettings.Get;

/// <summary>Clinic-wide settings. The village fields describe the site-wide village, which is kept while the toggle is off.</summary>
public sealed record Response(
    bool FixedVillageEnabled,
    Guid? FixedVillageCodeId,
    string? FixedVillageCode,
    string? FixedVillageName,
    string? FixedVillageColorHex
);
