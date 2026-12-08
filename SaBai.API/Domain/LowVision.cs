namespace SaBai.API.Domain;

/// <summary>
/// The three low-vision checks for one acuity reading (upstream #545): can the patient count fingers, see hand
/// movement, perceive light. Each is yes, no or not checked (null).
/// </summary>
public sealed class LowVisionAnswers
{
    public bool? Fingers { get; set; }

    public bool? Hand { get; set; }

    public bool? Light { get; set; }

    public LowVisionAnswers Copy() => new() { Fingers = Fingers, Hand = Hand, Light = Light };
}

/// <summary>Low-vision answers per acuity reading; a reading with no checks recorded is null.</summary>
public sealed class LowVisionResults
{
    public LowVisionAnswers? RightEyeDegree { get; set; }

    public LowVisionAnswers? LeftEyeDegree { get; set; }

    public LowVisionAnswers? RightEyeDegreeAfterGlasses { get; set; }

    public LowVisionAnswers? LeftEyeDegreeAfterGlasses { get; set; }

    public LowVisionResults Copy() =>
        new()
        {
            RightEyeDegree = RightEyeDegree?.Copy(),
            LeftEyeDegree = LeftEyeDegree?.Copy(),
            RightEyeDegreeAfterGlasses = RightEyeDegreeAfterGlasses?.Copy(),
            LeftEyeDegreeAfterGlasses = LeftEyeDegreeAfterGlasses?.Copy(),
        };

    public bool IsEmpty =>
        RightEyeDegree is null && LeftEyeDegree is null && RightEyeDegreeAfterGlasses is null && LeftEyeDegreeAfterGlasses is null;
}
