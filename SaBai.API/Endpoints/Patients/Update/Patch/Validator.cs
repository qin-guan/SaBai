using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.Update.Patch;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(255).When(x => x.Name is not null);
        RuleFor(x => x.IdentificationNumber).MaximumLength(255)
            .Must(value => value is null || value.Trim().All(c => c >= '0' && c <= '9'))
            .WithMessage("Identification number must contain digits only. Leave it blank if unknown.");
        RuleFor(x => x.ContactNo).MaximumLength(255)
            .Must(value => value is null || value.Trim().All(c => c >= '0' && c <= '9'))
            .WithMessage("Phone number must contain digits only. Leave it blank if unknown.");
        RuleFor(x => x.Gender).IsInEnum().When(x => x.Gender is not null);
        RuleFor(x => x.DrugAllergy).NotEmpty().When(x => x.DrugAllergy is not null);
        RuleFor(x => x.VillageCodeId).NotEmpty().When(x => x.VillageCodeId is not null);
        RuleFor(x => x.RegistrationRemarks)
            .Must(VisitRemarks.IsWithinLimit)
            .WithMessage($"Registration remarks must be {VisitRemarks.MaxLength} characters or fewer.");
        RuleFor(x => x.Scoliosis).MaximumLength(255);
        RuleFor(x => x.VoiceChangeAge).GreaterThan(0).When(x => x.VoiceChangeAge is not null);
        RuleFor(x => x.PubarcheAge).GreaterThan(0).When(x => x.PubarcheAge is not null);
        RuleFor(x => x.MenarcheAge).GreaterThan(0).When(x => x.MenarcheAge is not null);
        RuleFor(x => x.ThelarcheAge).GreaterThan(0).When(x => x.ThelarcheAge is not null);
        RuleForEach(x => x.Tags)
            .Must(t => string.IsNullOrWhiteSpace(t) || t.Trim().Length <= TagSync.MaxTagLength)
            .WithMessage($"Tags must be {TagSync.MaxTagLength} characters or fewer.");
    }
}
