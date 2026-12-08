namespace SaBai.API.Endpoints.Eyesight.Create.Post;

/// <summary>Eyesight readings to record against a visit.</summary>
public sealed record Request
{
    /// <summary>Id for the new record, chosen by the client; generated when omitted. Resending a create with the same id returns the existing record.</summary>
    public Guid? Id { get; init; }

    public Guid VisitId { get; init; }

    public string? LeftEyeDegree { get; init; }

    public string? RightEyeDegree { get; init; }

    public string? LeftEyePinhole { get; init; }

    public string? RightEyePinhole { get; init; }

    /// <summary>Visual acuity with the fitted glasses on; same notation as the eye degrees.</summary>
    public string? LeftEyeDegreeAfterGlasses { get; init; }

    /// <summary>Visual acuity with the fitted glasses on; same notation as the eye degrees.</summary>
    public string? RightEyeDegreeAfterGlasses { get; init; }

    /// <summary>
    /// Counting-fingers, hand-movement and light checks per acuity reading. A reading sent with checks is stored as
    /// the acuity the checks stand for (CF, HM, LP or NLP), except a 6/60 or 6/120 reading, which is kept with the
    /// checks alongside. A reading sent without checks clears its checks; checks of readings not mentioned are kept.
    /// </summary>
    public global::SaBai.API.Domain.LowVisionResults? LowVisionResults { get; init; }

    public string? LeftAstigmatism { get; init; }

    public string? RightAstigmatism { get; init; }

    public string? Comments { get; init; }

    public string? LeftPrescribedGlassesDegree { get; init; }

    public string? RightPrescribedGlassesDegree { get; init; }
}
