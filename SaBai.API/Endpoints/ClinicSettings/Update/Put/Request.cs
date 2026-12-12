namespace SaBai.API.Endpoints.ClinicSettings.Update.Put;

public sealed record Request
{
    /// <summary>Record every new registration and visit against <see cref="FixedVillageCodeId"/> instead of letting staff choose.</summary>
    public bool FixedVillageEnabled { get; init; }

    /// <summary>The site-wide village. Required when enabling; when omitted while turning off, the stored one is kept.</summary>
    public Guid? FixedVillageCodeId { get; init; }
}
