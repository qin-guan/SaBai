namespace SaBai.API.Domain;

/// <summary>
/// Clinic-wide settings: a single row (<see cref="SingletonId"/>), absent until an admin first
/// saves a setting. Absent means every setting has its default.
/// </summary>
public sealed class ClinicSettings : ITrackedEntity
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;

    /// <summary>
    /// When on, every new registration and visit is recorded against <see cref="FixedVillageCodeId"/>
    /// and the village a client sends is ignored. When off, staff choose the village themselves.
    /// </summary>
    public bool FixedVillageEnabled { get; set; }

    /// <summary>The site-wide village. Kept while the toggle is off so it can be switched back on.</summary>
    public Guid? FixedVillageCodeId { get; set; }

    public VillageCode? FixedVillageCode { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public Guid? UpdatedByUserId { get; set; }
}
