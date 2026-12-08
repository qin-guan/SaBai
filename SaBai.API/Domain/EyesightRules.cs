using System.Text.RegularExpressions;

namespace SaBai.API.Domain;

/// <summary>The four acuity readings of an eyesight record as a request sent them (null: not sent).</summary>
public sealed record AcuityReadings(
    string? LeftEyeDegree,
    string? RightEyeDegree,
    string? LeftEyeDegreeAfterGlasses,
    string? RightEyeDegreeAfterGlasses
);

public static partial class EyesightRules
{
    public const string AcuityMessage =
        "Must be VA notation (e.g. 6/9, 6/9+2, 6/9-3, 6/120) or CF, HM, LP, NLP";

    public const string PinholeMessage =
        "Must be VA notation (e.g. 6/9, 6/9+2, 6/9-3, 6/120), CF, HM, LP, NLP, or NI";

    public static string? NormalizeAcuity(string? value) =>
        Normalize(value, AcuityPattern(), AcuityMessage);

    public static string? NormalizePinhole(string? value) =>
        Normalize(value, PinholePattern(), PinholeMessage);

    private static string? Normalize(string? value, Regex pattern, string message)
    {
        if (value is null)
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length == 0)
        {
            return null;
        }

        if (!pattern.IsMatch(trimmed))
        {
            throw new BadRequestException(message);
        }

        return trimmed.ToUpperInvariant();
    }

    /// <summary>The acuity a set of low-vision answers stands for (upstream #545): CF, HM, LP, NLP, or none.</summary>
    public static string? LowVisionAcuity(LowVisionAnswers answers) =>
        answers.Fingers == true ? "CF"
        : answers.Hand == true ? "HM"
        : answers.Light == true ? "LP"
        : answers.Light == false ? "NLP"
        : null;

    /// <summary>6/60 and 6/120 readings keep their chart value and also take the three low-vision checks.</summary>
    public static bool NeedsLowVisionChecks(string? acuity) =>
        acuity is not null && LowVisionSnellenPattern().IsMatch(acuity.Trim());

    /// <summary>
    /// Applies the acuity readings and low-vision answers of a create or update the way upstream does (#545): a
    /// reading sent with answers becomes the acuity the answers stand for, unless it is a 6/60 or 6/120 chart
    /// reading, which is kept (with the answers alongside); answers sent without the reading do the same against
    /// the stored reading. A reading sent without answers clears that reading's answers. Answers for the other
    /// readings are kept. <paramref name="sent"/> holds the readings as sent (null: not sent; blank: cleared).
    /// </summary>
    public static void Apply(Eyesight entity, AcuityReadings sent, LowVisionResults? answers)
    {
        var results = entity.LowVisionResults?.Copy() ?? new LowVisionResults();
        entity.LeftEyeDegree = Reading(sent.LeftEyeDegree, answers?.LeftEyeDegree, entity.LeftEyeDegree, a => results.LeftEyeDegree = a);
        entity.RightEyeDegree = Reading(sent.RightEyeDegree, answers?.RightEyeDegree, entity.RightEyeDegree, a => results.RightEyeDegree = a);
        entity.LeftEyeDegreeAfterGlasses = Reading(
            sent.LeftEyeDegreeAfterGlasses, answers?.LeftEyeDegreeAfterGlasses, entity.LeftEyeDegreeAfterGlasses, a => results.LeftEyeDegreeAfterGlasses = a);
        entity.RightEyeDegreeAfterGlasses = Reading(
            sent.RightEyeDegreeAfterGlasses, answers?.RightEyeDegreeAfterGlasses, entity.RightEyeDegreeAfterGlasses, a => results.RightEyeDegreeAfterGlasses = a);
        entity.LowVisionResults = results.IsEmpty ? null : results;
    }

    private static string? Reading(string? sent, LowVisionAnswers? answers, string? stored, Action<LowVisionAnswers?> setAnswers)
    {
        var measured = sent is null ? null : NormalizeAcuity(sent);
        if (answers is not null)
        {
            setAnswers(answers.Copy());
            if (sent is not null)
            {
                return NeedsLowVisionChecks(measured) ? measured : LowVisionAcuity(answers);
            }

            return NeedsLowVisionChecks(stored) ? stored : LowVisionAcuity(answers);
        }

        if (sent is null)
        {
            return stored;
        }

        setAnswers(null);
        return measured;
    }

    [GeneratedRegex(@"^6/(60|120)([+-]\d{1,2})?$", RegexOptions.IgnoreCase)]
    private static partial Regex LowVisionSnellenPattern();

    [GeneratedRegex(
        @"^(6/(7\.5|6|9|12|15|18|24|36|60|120)([+-]\d{1,2})?|CF|HM|LP|NLP)$",
        RegexOptions.IgnoreCase
    )]
    private static partial Regex AcuityPattern();

    [GeneratedRegex(
        @"^(6/(7\.5|6|9|12|15|18|24|36|60|120)([+-]\d{1,2})?|CF|HM|LP|NLP|NI)$",
        RegexOptions.IgnoreCase
    )]
    private static partial Regex PinholePattern();
}
