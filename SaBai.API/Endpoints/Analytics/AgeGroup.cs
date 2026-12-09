namespace SaBai.API.Endpoints.Analytics;

/// <summary>Which patients the analytics count, by their age on the day of each record.</summary>
public enum AgeGroup
{
    /// <summary>Everyone.</summary>
    All,

    /// <summary>Patients who had not yet turned 18.</summary>
    Under18,

    /// <summary>Patients aged 18 or over.</summary>
    Adult,
}

public static class AgeGroups
{
    public const int AdultAge = 18;

    /// <summary>
    /// Whether a patient born on <paramref name="dateOfBirth"/> belongs to <paramref name="group"/>
    /// at <paramref name="at"/>. A patient is an adult from their 18th birthday, so someone who
    /// turns 18 during a clinic is counted under 18 before the birthday and as an adult from it.
    /// </summary>
    public static bool Includes(this AgeGroup group, DateTimeOffset dateOfBirth, DateTimeOffset at)
    {
        if (group == AgeGroup.All)
        {
            return true;
        }

        var isAdult = dateOfBirth.AddYears(AdultAge) <= at;
        return group == AgeGroup.Adult ? isAdult : !isAdult;
    }
}
