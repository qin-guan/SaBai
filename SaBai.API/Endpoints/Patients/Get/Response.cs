using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.Get;

/// <summary>
/// A patient, including display id and latest visit. The last eleven fields are the registration
/// fields stored on the patient's earliest visit (null when none were recorded or the patient has no visit).
/// </summary>
public sealed record Response(
    Guid Id,
    string Name,
    string? IdentificationNumber,
    string? ContactNo,
    Gender Gender,
    DateTimeOffset DateOfBirth,
    string DrugAllergy,
    bool HasPoorCard,
    bool HasBS2Card,
    bool HasSabaiCard,
    bool ToGetReport,
    Guid? VillageCodeId,
    string? VillageCode,
    string DisplayId,
    string FilterString,
    DateTimeOffset? LastVisitDate,
    Guid? LastVisitId,
    bool HasPhoto,
    bool HasFace,
    IReadOnlyList<string> Tags,
    string? RegistrationRemarks,
    string? Scoliosis,
    bool? Pallor,
    bool? VoiceChange,
    int? VoiceChangeAge,
    bool? Pubarche,
    int? PubarcheAge,
    bool? Menarche,
    int? MenarcheAge,
    bool? Thelarche,
    int? ThelarcheAge
);
