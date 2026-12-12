using System.Reflection;
using System.Text.Json.Serialization;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Referrals.Pdf.Get;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request>
{
    // Dates are printed as the clinic's calendar day (Cambodia has no DST).
    private static readonly TimeSpan ClinicOffset = TimeSpan.FromHours(7);

    public override void Configure()
    {
        Get("/referrals/{Id}/pdf");
        // Dental staff download dental referrals only; the kind is checked once it is loaded.
        Roles([.. StaffRoles.ReferralWork, .. StaffRoles.DentalWork]);
        Summary(s => s.Summary = "Download a referral (medical or dental) as a PDF");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        // Patient, village and visit come from the referral's visit, which every referral has.
        var referral = await db
            .Referrals.AsNoTracking()
            .Include(x => x.ReferredTo)
            .Include(x => x.Visit)
                .ThenInclude(x => x.Patient)
                    .ThenInclude(x => x.VillageCode)
            .Include(x => x.Visit)
                .ThenInclude(x => x.VillageCode)
            .Include(x => x.Consult)
                .ThenInclude(x => x!.Doctor)
            .Include(x => x.Consult)
                .ThenInclude(x => x!.Diagnoses)
            .Include(x => x.DentalConsult)
            .FirstOrNotFoundAsync(x => x.Id == req.Id, "Referral was not found.", ct);
        if (!ReferralProjection.MayAccess(User, referral.Kind, write: false))
        {
            await Send.ForbiddenAsync(ct);
            return;
        }

        var visit = referral.Visit;
        var patient = visit.Patient;
        var village = patient.VillageCode ?? visit.VillageCode;
        var displayId = Patient.FormatDisplayId(village.Code, patient.Number);
        var consultOn = (
            referral.Consult?.Date ?? referral.DentalConsult?.RecordedAt ?? visit.Date
        ).ToOffset(ClinicOffset);
        var dateOfBirth = patient.DateOfBirth.ToOffset(ClinicOffset);

        var bytes = PdfDocument.Create(
            new ReferralPdfContent(
                displayId,
                patient.Name,
                village.Name,
                patient.Gender.ToString(),
                FormatDate(dateOfBirth),
                AgeAt(dateOfBirth, consultOn),
                patient.DrugAllergy,
                FormatDate(referral.CreatedAt.ToOffset(ClinicOffset)),
                referral.ReferredFor,
                referral.ReferralNotes,
                referral.ReferredTo?.Name,
                referral.ClassOfService is { } serviceClass ? ServiceClassLabel(serviceClass) : null,
                referral.GuardiansContacted is { } guardians ? GuardiansLabel(guardians) : null,
                referral.DescriptionOfService,
                referral.PatientSummaryFromScreening,
                referral.RemarksAtBooth,
                ConsultBlock(referral, consultOn),
                referral.Priority?.ToString(),
                referral.RecommendedFacility,
                patient.ContactNo
            )
        );

        var safeId = new string(
            displayId.Select(ch => char.IsAsciiLetterOrDigit(ch) ? ch : '_').ToArray()
        );
        var fileName = $"referral{referral.Id}_report_{safeId}.pdf";
        HttpContext.Response.Headers.CacheControl = "private, no-store";
        await Send.StreamAsync(
            new MemoryStream(bytes),
            fileName,
            bytes.Length,
            "application/pdf",
            cancellation: ct
        );
    }

    /// <summary>
    /// A medical referral prints the doctor's consult; a dental one prints the dental consult's chief
    /// complaint, diagnoses and remarks (there is no doctor).
    /// </summary>
    private static ReferralPdfConsult? ConsultBlock(Referral referral, DateTimeOffset on)
    {
        if (referral.Consult is { } consult)
        {
            return new ReferralPdfConsult(
                "Consultation",
                FormatDate(on),
                consult.Doctor.Nickname,
                [
                    new("Past medical history", consult.PastMedicalHistory),
                    new("Consultation", consult.Consultation),
                ],
                [
                    .. consult
                        .Diagnoses.OrderBy(x => x.Id)
                        .Select(x => new ReferralPdfDiagnosis(FormatCategory(x.Category), x.Details)),
                ],
                [new("Plan", consult.TreatmentPlan), new("Remarks", consult.Remarks)]
            );
        }

        if (referral.DentalConsult is { } dental)
        {
            return new ReferralPdfConsult(
                "Dental consultation",
                FormatDate(on),
                null,
                [new("Chief complaint", dental.ChiefComplaint)],
                [.. dental.Diagnoses.Select(x => new ReferralPdfDiagnosis(null, x, ShowCategory: false))],
                [new("Remarks", dental.Remarks)]
            );
        }

        return null;
    }

    private static string FormatDate(DateTimeOffset value) =>
        value.ToString("dd MMM yyyy", System.Globalization.CultureInfo.InvariantCulture);

    private static int AgeAt(DateTimeOffset birth, DateTimeOffset on)
    {
        var age = on.Year - birth.Year;
        if (on.Month < birth.Month || (on.Month == birth.Month && on.Day < birth.Day))
        {
            age--;
        }
        return Math.Max(age, 0);
    }

    private static string ServiceClassLabel(ReferralServiceClass value) =>
        value switch
        {
            ReferralServiceClass.ChronicManagement => "Chronic Management",
            ReferralServiceClass.ImagingDiagnostics => "Imaging / Diagnostics",
            ReferralServiceClass.DefinitiveTreatment => "Definitive Treatment",
            ReferralServiceClass.SymptomaticTreatment => "Symptomatic Treatment",
            _ => value.ToString(),
        };

    private static string GuardiansLabel(GuardiansContacted value) =>
        value switch
        {
            GuardiansContacted.NotApplicable => "Not applicable",
            _ => value.ToString(),
        };

    private static string FormatCategory(DiagnosisCategory? category)
    {
        if (category is null)
        {
            return "";
        }

        var field = typeof(DiagnosisCategory).GetField(category.Value.ToString());
        return field?.GetCustomAttribute<JsonStringEnumMemberNameAttribute>()?.Name
            ?? category.Value.ToString();
    }
}
