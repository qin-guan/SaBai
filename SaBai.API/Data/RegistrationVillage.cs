using Microsoft.EntityFrameworkCore;
using SaBai.API.Domain;

namespace SaBai.API.Data;

public static class RegistrationVillage
{
    /// <summary>
    /// The village a new registration or visit is recorded against: the site-wide village while
    /// that setting is on (the client's choice is ignored), otherwise the one the client sent.
    /// </summary>
    public static async Task<VillageCode> ResolveAsync(
        this AppDbContext db,
        Guid? requestedId,
        CancellationToken ct
    )
    {
        var settings = await db.ClinicSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        Guid? chosen = settings is { FixedVillageEnabled: true, FixedVillageCodeId: { } fixedId }
            ? fixedId
            : requestedId;
        if (chosen is not { } id || id == Guid.Empty)
        {
            throw new BadRequestException("Village code is required.");
        }

        return await db
            .VillageCodes.AsNoTracking()
            .FirstOrNotFoundAsync(x => x.Id == id, "Village code was not found.", ct);
    }
}
