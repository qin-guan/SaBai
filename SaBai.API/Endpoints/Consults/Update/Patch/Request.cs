using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Consults.Update.Patch;

/// <summary>
/// Partial update. Omitted fields are left unchanged. When <see cref="Diagnoses"/> is sent it is the
/// consult's full list of diagnoses: entries with an id of an existing diagnosis are updated, other
/// entries are added, and existing diagnoses that are missing from the list are removed. Orders are
/// not edited. Changing <see cref="ReferralSummary"/> or <see cref="ReferralNotes"/> also updates
/// every referral of this consult so the two copies never differ.
/// </summary>
public sealed record Request
{
    public Guid Id { get; init; }

    public string? PastMedicalHistory { get; init; }

    public string? Consultation { get; init; }

    public string? TreatmentPlan { get; init; }

    public string? ReferredFor { get; init; }

    /// <summary>Short one-line summary (max 255 characters); trimmed. Blank clears it; omit to leave it unchanged.</summary>
    public string? ReferralSummary { get; init; }

    /// <summary>Referral remarks/notes; trimmed. Blank clears them; omit to leave them unchanged.</summary>
    public string? ReferralNotes { get; init; }

    public string? Remarks { get; init; }

    /// <summary>The consult's complete diagnoses after the edit; at least one. Omit to leave them unchanged.</summary>
    public IReadOnlyList<DiagnosisInput>? Diagnoses { get; init; }
}

/// <summary>One diagnosis in an edited consult.</summary>
public sealed record DiagnosisInput
{
    /// <summary>Id of an existing diagnosis to update; omitted (or unknown) for a new one.</summary>
    public Guid? Id { get; init; }

    public string Details { get; init; } = "";

    public DiagnosisCategory? Category { get; init; }
}
