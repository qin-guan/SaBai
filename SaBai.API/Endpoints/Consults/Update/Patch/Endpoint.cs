using FastEndpoints;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Consults.Update.Patch;

public sealed class Endpoint(AppDbContext db) : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Patch("/consults/{Id}");
        Roles(StaffRoles.DoctorWork);
        Summary(s => s.Summary = "Update a consult's text and diagnoses within 24 hours");
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        var consult = await db
            .Consults.Include(x => x.Doctor)
            .Include(x => x.Diagnoses)
            .Include(x => x.Referrals)
            .FirstOrNotFoundAsync(x => x.Id == req.Id, "Consult was not found.", ct);

        if (consult.IsEditLocked(DateTimeOffset.UtcNow))
        {
            throw new LockedException("Cannot edit consult after 24 hours");
        }

        if (req.PastMedicalHistory is not null)
        {
            consult.PastMedicalHistory = req.PastMedicalHistory;
        }

        if (req.Consultation is not null)
        {
            consult.Consultation = req.Consultation;
        }

        if (req.TreatmentPlan is not null)
        {
            consult.TreatmentPlan = req.TreatmentPlan;
        }

        if (req.ReferredFor is not null)
        {
            consult.ReferredFor = req.ReferredFor;
        }

        if (req.ReferralSummary is not null)
        {
            consult.ReferralSummary = string.IsNullOrWhiteSpace(req.ReferralSummary)
                ? null
                : req.ReferralSummary.Trim();
            // The referrals list shows the referral's own copy, so keep it in step with the consult's.
            foreach (var referral in consult.Referrals)
            {
                referral.ReferralSummary = consult.ReferralSummary;
            }
        }

        if (req.ReferralNotes is not null)
        {
            // Blank clears the notes; trim so the consult and its referrals stay aligned.
            consult.ReferralNotes = string.IsNullOrWhiteSpace(req.ReferralNotes)
                ? null
                : req.ReferralNotes.Trim();
            // The previous-consults card and referral pages read the referral's own copy.
            foreach (var referral in consult.Referrals)
            {
                referral.ReferralNotes = consult.ReferralNotes;
            }
        }

        if (req.Remarks is not null)
        {
            consult.Remarks = req.Remarks;
        }

        if (req.Diagnoses is not null)
        {
            ReplaceDiagnoses(consult, req.Diagnoses);
        }

        await db.SaveChangesAsync(ct);
        await Send.OkAsync(Response.From(consult), ct);
    }

    private void ReplaceDiagnoses(Consult consult, IReadOnlyList<DiagnosisInput> diagnoses)
    {
        if (diagnoses.Count == 0)
        {
            throw new BadRequestException("A consult needs at least one diagnosis.");
        }

        var kept = new HashSet<Guid>();
        foreach (var input in diagnoses)
        {
            var details = input.Details.Trim();
            if (details.Length == 0)
            {
                throw new BadRequestException("Diagnosis details are required.");
            }

            var existing = input.Id is Guid id
                ? consult.Diagnoses.FirstOrDefault(x => x.Id == id)
                : null;
            if (existing is not null)
            {
                existing.Details = details;
                existing.Category = input.Category;
                kept.Add(existing.Id);
                continue;
            }

            var added = new Diagnosis
            {
                Id = input.Id ?? Guid.CreateVersion7(),
                Details = details,
                Category = input.Category,
                ConsultId = consult.Id,
            };
            // The id is client-chosen, so tell EF this row is new instead of letting it guess.
            db.Diagnoses.Add(added);
            kept.Add(added.Id);
        }

        foreach (var removed in consult.Diagnoses.Where(x => !kept.Contains(x.Id)).ToList())
        {
            consult.Diagnoses.Remove(removed);
            db.Diagnoses.Remove(removed);
        }
    }
}
