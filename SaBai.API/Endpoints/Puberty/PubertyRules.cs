using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Puberty;

internal static class PubertyRules
{
    public static void EnsureAges(
        bool? pubarche,
        int? pubarcheAge,
        bool? thelarche,
        int? thelarcheAge,
        bool? menarche,
        int? menarcheAge,
        bool? voiceChange,
        int? voiceChangeAge,
        bool? testicularGrowth,
        int? testicularGrowthAge
    )
    {
        Ensure(pubarche, pubarcheAge, "pubarche", "pubarcheAge");
        Ensure(thelarche, thelarcheAge, "thelarche", "thelarcheAge");
        Ensure(menarche, menarcheAge, "menarche", "menarcheAge");
        Ensure(voiceChange, voiceChangeAge, "voiceChange", "voiceChangeAge");
        Ensure(testicularGrowth, testicularGrowthAge, "testicularGrowth", "testicularGrowthAge");
    }

    /// <summary>
    /// An age only means something while its sign is present: a PATCH that turns a sign to
    /// "no" drops the age saved when it was "yes" (the PATCH itself can only set values).
    /// </summary>
    public static void ClearAgesOfAbsentSigns(PubertyAssessment entity)
    {
        if (entity.Pubarche == false)
        {
            entity.PubarcheAge = null;
        }

        if (entity.Thelarche == false)
        {
            entity.ThelarcheAge = null;
        }

        if (entity.Menarche == false)
        {
            entity.MenarcheAge = null;
        }

        if (entity.VoiceChange == false)
        {
            entity.VoiceChangeAge = null;
        }

        if (entity.TesticularGrowth == false)
        {
            entity.TesticularGrowthAge = null;
        }
    }

    private static void Ensure(bool? flag, int? age, string flagName, string ageName)
    {
        if (flag == false && age is not null)
        {
            throw new BadRequestException($"{ageName} must not be set when {flagName} is false");
        }
    }
}
