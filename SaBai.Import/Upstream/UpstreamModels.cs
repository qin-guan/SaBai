using SaBai.API.Domain;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SaBai.Import.Upstream;

// Shapes of the upstream query results (the "json" part of each superjson payload), named after
// the select lists in upstream's routers. Dates arrive as ISO-8601 strings; Postgres numeric
// columns arrive as strings (Drizzle returns numeric as string).

public sealed record UpVillageCode(
    int Id,
    string Code,
    string Name,
    string ColorHex,
    bool IsVisible,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);

public sealed record UpPatient(
    int Id,
    string Name,
    string? IdentificationNumber,
    string? ContactNo,
    string Gender,
    DateTimeOffset DateOfBirth,
    bool HasPoorCard,
    bool HasBS2Card,
    string DrugAllergy,
    bool HasSabaiCard,
    string? PatientImagePublicId,
    string? RekognitionFaceId,
    string? PatientImageUrl
);

/// <summary>
/// <paramref name="RegistrationRemarks"/> is upstream's <c>visits.registration_remarks</c> (migration 0043); null
/// when blank or when the upstream does not have it.
/// </summary>
public sealed record UpVisit(int Id, DateTimeOffset Date, int PatientId, int VillageCodeId, string? RegistrationRemarks = null);

public sealed record UpVitals(
    int Id,
    string? Height,
    string? Weight,
    string? Temperature,
    int? Systolic,
    int? Diastolic,
    int? HeartRate,
    string? HemocueCount,
    bool? DiabetesMellitus,
    string? UrineTest,
    string? BloodGlucoseNonFasting,
    string? BloodGlucoseFasting,
    string? Hba1c,
    string? Others,
    int VisitId
);

public sealed record UpPuberty(
    int Id,
    bool? Pubarche,
    int? PubarcheAge,
    bool? Thelarche,
    int? ThelarcheAge,
    bool? Menarche,
    int? MenarcheAge,
    bool? VoiceChange,
    int? VoiceChangeAge,
    bool? TesticularGrowth,
    int? TesticularGrowthAge,
    string? AdditionalNotes,
    int VitalId
);

public sealed record UpEyesight(
    int Id,
    int VisitId,
    string? LeftEyeDegree,
    string? RightEyeDegree,
    string? LeftEyePinhole,
    string? RightEyePinhole,
    string? LeftAstigmatism,
    string? RightAstigmatism,
    string? Comments,
    string? LeftPrescribedGlassesDegree,
    string? RightPrescribedGlassesDegree,
    string? LeftEyeDegreeAfterGlasses = null,
    string? RightEyeDegreeAfterGlasses = null,
    LowVisionResults? LowVisionResults = null
);

public sealed record UpDiagnosis(int Id, string Details, string? Category, int ConsultId);

public sealed record UpConsult(
    int Id,
    DateTimeOffset Date,
    string? PastMedicalHistory,
    string? Consultation,
    string? TreatmentPlan,
    string? Remarks,
    Guid DoctorId,
    int VisitId,
    IReadOnlyList<UpDiagnosis>? Diagnoses
);

/// <summary>
/// An upstream <c>referrals</c> row. Everything after <see cref="CreatedAt"/> was added to upstream
/// later (booth, party and money sections, partner, run, summary: migrations 0032 to 0040) and
/// defaults when an older upstream does not return it. A row without <see cref="ConsultId"/> is a
/// dental referral: <see cref="DentalId"/> (or else <see cref="VisitId"/>) says which dental consult,
/// when upstream's <c>referrals</c> table has a column linking it to <c>dental</c> (or to <c>visits</c>).
/// </summary>
public sealed record UpReferral(
    int Id,
    string ReferredFor,
    string? ReferralNotes,
    string ReferralState,
    string? ReferralOutcome,
    int? ConsultId,
    DateTimeOffset CreatedAt,
    string? ReferralSummary = null,
    DateTimeOffset? UpdatedAt = null,
    Guid? ReferredToId = null,
    // Referral booth section
    Guid? MemberInChargeId = null,
    string? GuardiansContacted = null,
    string? ClassOfService = null,
    string? DescriptionOfService = null,
    string? PatientSummaryFromScreening = null,
    string? RemarksAtBooth = null,
    int? ReferralRunId = null,
    // Referral party section
    Guid? MemberOnRunId = null,
    bool PresentAtReferralParty = false,
    bool FollowUp = false,
    bool DoctorsUpdated = false,
    // Money section (numeric(10,2) arrives as a string)
    string? AmountPaidUsd = null,
    int? AmountPaidRiels = null,
    Guid? MemberWhoPaidId = null,
    // Dental referrals (no consult): the dental row, or the visit, the referral belongs to
    int? DentalId = null,
    int? VisitId = null
);

/// <summary>
/// An upstream <c>referral_runs</c> row: one bus run. <see cref="Date"/> is a plain local date
/// (<c>yyyy-MM-dd</c>) and <see cref="Time"/> a plain local time (<c>HH:mm:ss</c>), as strings.
/// </summary>
public sealed record UpReferralRun(
    int Id,
    string Date,
    string Time,
    bool IsAcceptingNewReferrals,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);

public sealed record UpReferralPartner(
    Guid Id,
    string Name,
    string? Remarks,
    bool IsActive,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);

public sealed record UpIngredient(int Id, string Name, string UnitOfMeasurement, int FallBelow, string? Remarks);

public sealed record UpBrand(int Id, string Name, int ActiveIngredientId, string? Remarks);

public sealed record UpStock(
    int Id,
    int MedicationBrandId,
    int Quantity,
    DateTimeOffset Expiry,
    string Location,
    string StockStatus,
    string? Remarks
);

/// <summary>
/// An upstream <c>orders</c> row. The database source knows the consult; the tRPC source reads only
/// <c>ordersRouter.listPending</c>, which names the visit instead (<see cref="VisitId"/>) and the
/// ingredient by name; the importer then looks the consult up through the visit.
/// </summary>
public sealed record UpOrder(
    int Id,
    int? ConsultId,
    string DosageInstructions,
    string Status,
    int Quantity,
    int? VisitId = null,
    string? ActiveIngredientName = null
);

/// <summary>An upstream <c>order_items</c> row: the stock row that was reserved for the order.</summary>
public sealed record UpOrderItem(int OrderId, int StockId);

/// <summary>
/// A <c>stock_changes</c> row that moved a stock row into <c>reserved</c> or <c>dispensed</c>
/// (database source only). The importer reads when and by whom, because <c>orders</c> has no
/// timestamp or user of its own.
/// </summary>
public sealed record UpStockStatusChange(int StockId, string PreviousValue, string NewValue, Guid UserId, DateTimeOffset CreatedAt);

/// <summary>One visit of <c>ordersRouter.listPending</c> (only what the import needs).</summary>
public sealed record UpPendingVisit(int VisitId, IReadOnlyList<UpPendingOrder>? Orders);

public sealed record UpPendingOrder(
    int Id,
    int Quantity,
    string DosageInstructions,
    string? ActiveIngredientName,
    IReadOnlyList<UpPendingOrderItem>? Items
);

public sealed record UpPendingOrderItem(int StockId);

public sealed record UpBroadcast(
    int Id,
    string Title,
    string Body,
    string Severity,
    Guid? CreatedBy,
    DateTimeOffset CreatedAt,
    DateTimeOffset? PublishedAt,
    int Attempts,
    string? SenderName
);

public sealed record UpFile(
    int Id,
    int? PatientId,
    string S3Key,
    string ContentType,
    string FileName,
    string Description,
    bool IsDeleted,
    DateTimeOffset CreatedAt,
    string FileUrl
);

// Rows only the database source can read (upstream has no tRPC query for them).

/// <summary>
/// An upstream <c>users</c> row. The placeholder staff accounts need only <see cref="Id"/> and
/// <see cref="Name"/>; the rest (SaBai's staff accounts have no counterpart) is read so the run can
/// say how much of it is not imported. The tRPC source knows <see cref="Team"/> only.
/// </summary>
public sealed record UpUser(
    Guid Id,
    string Name,
    string? Team = null,
    string? Year = null,
    string? Role = null,
    string? Remarks = null,
    bool HasAuthAccount = false
);

public sealed record UpChildVitals(
    int Id,
    string? GrossMotor,
    string? RedReflex,
    string? Scoliosis,
    bool? Pallor,
    string? OralCavity,
    string? Heart,
    string? Abdomen,
    string? Lungs,
    string? HernialOrifices,
    int VitalId
);

/// <summary>An upstream <c>dental</c> row with its <c>dental_diagnosis</c> descriptions (by id).</summary>
public sealed record UpDental(
    int Id,
    int? VisitId,
    string? PreviousDentalVisit,
    bool? Extraction,
    string? PreviousDentalTreatment,
    bool? Toothache,
    bool? DentalTrauma,
    bool? CurrentToothache,
    bool? ToothSensitivity,
    bool? BleedingGums,
    string? BrushingFrequency,
    string? FluorideToothpaste,
    string? SugarConsumption,
    string? OtherDentalHistory,
    string? ChiefComplaint,
    string? FacialSymmetry,
    bool? FacialSwelling,
    string? Lymphadenopathy,
    string? MouthOpening,
    string? OralHygiene,
    string? Plaque,
    bool? Calculus,
    string? GingivalCondition,
    string? Caries,
    bool? MissingTeeth,
    bool? FracturedTeeth,
    bool? MucosalLesions,
    string? Malocclusion,
    string? FluorideStatus,
    string? FluorideOperator,
    string? FluorideToothNumber,
    string? SealantStatus,
    string? SealantOperator,
    string? SealantToothNumber,
    string? SdfStatus,
    string? SdfOperator,
    string? SdfToothNumber,
    string? ScalingStatus,
    string? ScalingOperator,
    string? ScalingToothNumber,
    string? Remarks,
    string? Image,
    DateTimeOffset? CreatedAt,
    [property: JsonConverter(typeof(DentalDiagnosesConverter))] IReadOnlyList<string> Diagnoses,
    // Referral (migration 0041) and mouth photo (0039)
    string? ReferredFor = null,
    string? ReferralPriority = null,
    string? ReferralNotes = null,
    string? RecommendedFacility = null,
    int? MouthPhotoFileId = null
);

/// <summary>A file attached to a visit's dental consultation (<c>dental_attachments</c>).</summary>
public sealed record UpDentalAttachment(int VisitId, int FileId);

/// <summary>A dental record's mouth photo: the upstream <c>files</c> id.</summary>
public sealed record UpDentalMouthPhoto(int DentalId, int VisitId, int FileId);

/// <summary>Which upstream files the dental consultations link (the media phase links them once the files are copied).</summary>
public sealed record UpDentalFileLinks(IReadOnlyList<UpDentalMouthPhoto> MouthPhotos, IReadOnlyList<UpDentalAttachment> Attachments);

/// <summary>
/// The tRPC dental router returns diagnoses as <c>{ id, dentalId, description }</c> objects, the
/// database source as plain descriptions; both read as the descriptions in order.
/// </summary>
public sealed class DentalDiagnosesConverter : JsonConverter<IReadOnlyList<string>>
{
    public override IReadOnlyList<string> Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        var result = new List<string>();
        if (reader.TokenType == JsonTokenType.Null)
        {
            return result;
        }

        using var doc = JsonDocument.ParseValue(ref reader);
        foreach (var item in doc.RootElement.EnumerateArray())
        {
            var text = item.ValueKind == JsonValueKind.String
                ? item.GetString()
                : item.TryGetProperty("description", out var d) ? d.GetString() : null;
            if (text is not null)
            {
                result.Add(text);
            }
        }

        return result;
    }

    public override void Write(Utf8JsonWriter writer, IReadOnlyList<string> value, JsonSerializerOptions options) =>
        JsonSerializer.Serialize(writer, value, options);
}
