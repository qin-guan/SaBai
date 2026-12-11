using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.Update.Patch;

/// <summary>Partial patient update. Image fields are not accepted.</summary>
public sealed record Request
{
    public Guid Id { get; init; }

    public string? Name { get; init; }

    public string? IdentificationNumber { get; init; }

    public string? ContactNo { get; init; }

    public Gender? Gender { get; init; }

    public DateTimeOffset? DateOfBirth { get; init; }

    public string? DrugAllergy { get; init; }

    public bool? HasPoorCard { get; init; }

    public bool? HasBS2Card { get; init; }

    public bool? HasSabaiCard { get; init; }

    public bool? ToGetReport { get; init; }

    public Guid? VillageCodeId { get; init; }

    /// <summary>The full set of freeform tags the patient should have.</summary>
    public IReadOnlyList<string>? Tags { get; init; }

    // Registration fields (upstream #528), stored on the patient's earliest visit. Omitted stays unchanged;
    // the patient needs a visit (409 otherwise). Scoliosis, pallor and puberty are only kept for a patient
    // aged 18 or under by the date of birth after this update, and puberty only for the milestones of the
    // patient's gender. Missing vitals, child vitals and puberty rows are created.

    /// <summary>Notes from registration: trimmed, at most 2000 characters; blank clears them.</summary>
    public string? RegistrationRemarks { get; init; }

    /// <summary>Free text (the web forms use <c>normal</c> / <c>abnormal</c>), at most 255 characters; blank clears it.</summary>
    public string? Scoliosis { get; init; }

    public bool? Pallor { get; init; }

    /// <summary>Male: has the voice changed? An age needs this to be true.</summary>
    public bool? VoiceChange { get; init; }

    public int? VoiceChangeAge { get; init; }

    /// <summary>Male: pubic hair growth.</summary>
    public bool? Pubarche { get; init; }

    public int? PubarcheAge { get; init; }

    /// <summary>Female: menarche.</summary>
    public bool? Menarche { get; init; }

    public int? MenarcheAge { get; init; }

    /// <summary>Female: breast development.</summary>
    public bool? Thelarche { get; init; }

    public int? ThelarcheAge { get; init; }
}
