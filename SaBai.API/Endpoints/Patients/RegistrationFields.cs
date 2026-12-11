using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Endpoints.Puberty;
using Domain = SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients;

/// <summary>
/// The registration fields of a patient (upstream #528): registration remarks, scoliosis and pallor,
/// and the gendered puberty answers with their ages. They are stored on the patient's earliest visit,
/// the one registration opened: remarks on the visit, scoliosis and pallor on the child vitals of that
/// visit's vitals, puberty on that vitals' puberty assessment.
/// </summary>
public sealed record RegistrationScreening(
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
)
{
    public static readonly RegistrationScreening Empty = new(
        null, null, null, null, null, null, null, null, null, null, null
    );
}

internal static class RegistrationFields
{
    /// <summary>Child vitals are only screened below this age (upstream's PEDIATRIC_AGE_THRESHOLD).</summary>
    public const int PediatricAgeYears = 18;

    /// <summary>Puberty is screened up to and including this age.</summary>
    public const int PubertyMaxAgeYears = 18;

    // Dates are the clinic's calendar day (Cambodia has no DST), as on the referral PDF.
    private static readonly TimeSpan ClinicOffset = TimeSpan.FromHours(7);

    /// <summary>The registration fields as stored; all null when the patient has no visit or nothing was recorded.</summary>
    public static async Task<RegistrationScreening> LoadAsync(
        AppDbContext db,
        Guid patientId,
        CancellationToken ct
    ) =>
        await db
            .Visits.AsNoTracking()
            .Where(x => x.PatientId == patientId)
            .OrderBy(x => x.Date)
            .ThenBy(x => x.Id)
            .Select(x => new RegistrationScreening(
                x.RegistrationRemarks,
                x.Vitals!.ChildVitals!.Scoliosis,
                x.Vitals!.ChildVitals!.Pallor,
                x.Vitals!.Puberty!.VoiceChange,
                x.Vitals!.Puberty!.VoiceChangeAge,
                x.Vitals!.Puberty!.Pubarche,
                x.Vitals!.Puberty!.PubarcheAge,
                x.Vitals!.Puberty!.Menarche,
                x.Vitals!.Puberty!.MenarcheAge,
                x.Vitals!.Puberty!.Thelarche,
                x.Vitals!.Puberty!.ThelarcheAge
            ))
            .FirstOrDefaultAsync(ct) ?? RegistrationScreening.Empty;

    public static bool IsPediatric(DateTimeOffset dateOfBirth, DateTimeOffset now) =>
        AgeYears(dateOfBirth, now) < PediatricAgeYears;

    public static bool IsPubertyAge(DateTimeOffset dateOfBirth, DateTimeOffset now) =>
        AgeYears(dateOfBirth, now) <= PubertyMaxAgeYears;

    /// <summary>Whole years of age on the clinic's calendar day.</summary>
    private static int AgeYears(DateTimeOffset dateOfBirth, DateTimeOffset now)
    {
        var birth = dateOfBirth.ToOffset(ClinicOffset);
        var today = now.ToOffset(ClinicOffset);
        var age = today.Year - birth.Year;
        if (today.Month < birth.Month || (today.Month == birth.Month && today.Day < birth.Day))
        {
            age--;
        }

        return age;
    }

    /// <summary>
    /// Upserts the registration fields the request carries onto the patient's earliest visit (missing
    /// vitals, child vitals and puberty rows are created), in the caller's <c>SaveChanges</c>. Omitted
    /// fields stay as they are. Scoliosis and pallor are only kept for a patient under 18, and puberty for
    /// one aged 18 or under, judged by the date of birth the patient has after this update (an older
    /// patient's are ignored, as upstream does).
    /// </summary>
    /// <exception cref="ConflictException">Registration fields were sent for a patient with no visit.</exception>
    public static async Task ApplyAsync(
        AppDbContext db,
        Patient patient,
        Update.Patch.Request req,
        CancellationToken ct
    )
    {
        var hasChild = req.Scoliosis is not null || req.Pallor is not null;
        var hasPuberty =
            req.VoiceChange is not null || req.VoiceChangeAge is not null
            || req.Pubarche is not null || req.PubarcheAge is not null
            || req.Menarche is not null || req.MenarcheAge is not null
            || req.Thelarche is not null || req.ThelarcheAge is not null;
        if (req.RegistrationRemarks is null && !hasChild && !hasPuberty)
        {
            return;
        }

        if (hasPuberty)
        {
            EnsurePubertyAnswers(req, patient.Gender);
        }

        var visit = await db
            .Visits.Include(x => x.Vitals)
                .ThenInclude(x => x!.ChildVitals)
            .Include(x => x.Vitals)
                .ThenInclude(x => x!.Puberty)
            .Where(x => x.PatientId == patient.Id)
            .OrderBy(x => x.Date)
            .ThenBy(x => x.Id)
            .FirstOrDefaultAsync(ct);
        if (visit is null)
        {
            throw new ConflictException(
                "The patient has no visit to record registration details on."
            );
        }

        if (req.RegistrationRemarks is not null)
        {
            visit.RegistrationRemarks = VisitRemarks.Normalize(req.RegistrationRemarks);
        }

        var now = DateTimeOffset.UtcNow;
        hasChild &= IsPediatric(patient.DateOfBirth, now);
        hasPuberty &= IsPubertyAge(patient.DateOfBirth, now);
        if (!hasChild && !hasPuberty)
        {
            return;
        }

        var vitals = visit.Vitals;
        if (vitals is null)
        {
            vitals = new Domain.Vitals { VisitId = visit.Id };
            visit.Vitals = vitals;
            db.Vitals.Add(vitals);
        }

        if (hasChild)
        {
            var child = vitals.ChildVitals;
            if (child is null)
            {
                child = new Domain.ChildVitals { VitalsId = vitals.Id };
                vitals.ChildVitals = child;
                db.ChildVitals.Add(child);
            }

            if (req.Scoliosis is not null)
            {
                child.Scoliosis = ChildVitalsText(req.Scoliosis);
            }

            if (req.Pallor is { } pallor)
            {
                child.Pallor = pallor;
            }
        }

        if (hasPuberty)
        {
            var puberty = vitals.Puberty;
            if (puberty is null)
            {
                puberty = new Domain.PubertyAssessment { VitalsId = vitals.Id };
                vitals.Puberty = puberty;
                db.PubertyAssessments.Add(puberty);
            }

            // A milestone of the other gender is not screened: clear it so a gender change leaves no stale answer.
            if (patient.Gender == Gender.Male)
            {
                puberty.Menarche = puberty.Thelarche = null;
                puberty.MenarcheAge = puberty.ThelarcheAge = null;
            }
            else
            {
                puberty.VoiceChange = puberty.Pubarche = null;
                puberty.VoiceChangeAge = puberty.PubarcheAge = null;
            }

            if (req.VoiceChange is { } voiceChange) puberty.VoiceChange = voiceChange;
            if (req.VoiceChangeAge is { } voiceChangeAge) puberty.VoiceChangeAge = voiceChangeAge;
            if (req.Pubarche is { } pubarche) puberty.Pubarche = pubarche;
            if (req.PubarcheAge is { } pubarcheAge) puberty.PubarcheAge = pubarcheAge;
            if (req.Menarche is { } menarche) puberty.Menarche = menarche;
            if (req.MenarcheAge is { } menarcheAge) puberty.MenarcheAge = menarcheAge;
            if (req.Thelarche is { } thelarche) puberty.Thelarche = thelarche;
            if (req.ThelarcheAge is { } thelarcheAge) puberty.ThelarcheAge = thelarcheAge;

            // An age is only valid while its milestone is present (upstream's "requiresTrue" rule).
            EnsureAgeHasMilestone(req.VoiceChangeAge, puberty.VoiceChange, "voiceChange");
            EnsureAgeHasMilestone(req.PubarcheAge, puberty.Pubarche, "pubarche");
            EnsureAgeHasMilestone(req.MenarcheAge, puberty.Menarche, "menarche");
            EnsureAgeHasMilestone(req.ThelarcheAge, puberty.Thelarche, "thelarche");
            PubertyRules.ClearAgesOfAbsentSigns(puberty);
        }
    }

    private static string? ChildVitalsText(string value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// The existing puberty rules (an age may not be sent with its milestone false) plus upstream's:
    /// only the milestones screened for the patient's gender (male: voice change, pubarche; female:
    /// menarche, thelarche) are accepted.
    /// </summary>
    private static void EnsurePubertyAnswers(Update.Patch.Request req, Gender gender)
    {
        PubertyRules.EnsureAges(
            req.Pubarche,
            req.PubarcheAge,
            req.Thelarche,
            req.ThelarcheAge,
            req.Menarche,
            req.MenarcheAge,
            req.VoiceChange,
            req.VoiceChangeAge,
            null,
            null
        );

        var (notScreened, name) = gender == Gender.Male
            ? (
                req.Menarche is not null || req.MenarcheAge is not null
                    ? "menarche"
                    : req.Thelarche is not null || req.ThelarcheAge is not null ? "thelarche" : null,
                "male"
            )
            : (
                req.VoiceChange is not null || req.VoiceChangeAge is not null
                    ? "voiceChange"
                    : req.Pubarche is not null || req.PubarcheAge is not null ? "pubarche" : null,
                "female"
            );
        if (notScreened is not null)
        {
            throw new BadRequestException($"{notScreened} is not screened for {name} patients");
        }
    }

    private static void EnsureAgeHasMilestone(int? age, bool? milestone, string flagName)
    {
        if (age is not null && milestone != true)
        {
            throw new BadRequestException($"{flagName}Age requires {flagName} to be true");
        }
    }
}
