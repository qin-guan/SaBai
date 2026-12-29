using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Patients.Create.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).ClientId();
        RuleFor(x => x.VisitId).ClientId();
        RuleFor(x => x.VitalsId).ClientId();
        RuleFor(x => x.RegistrationRemarks)
            .Must(VisitRemarks.IsWithinLimit)
            .WithMessage(
                $"Registration remarks must be {VisitRemarks.MaxLength} characters or fewer."
            );
        RuleFor(x => x.Name).NotEmpty().MaximumLength(255);
        RuleFor(x => x.IdentificationNumber).MaximumLength(255)
            .Must(value => value is null || value.Trim().All(c => c >= '0' && c <= '9'))
            .WithMessage("Identification number must contain digits only. Leave it blank if unknown.");
        RuleFor(x => x.ContactNo).MaximumLength(255)
            .Must(value => value is null || value.Trim().All(c => c >= '0' && c <= '9'))
            .WithMessage("Phone number must contain digits only. Leave it blank if unknown.");
        RuleFor(x => x.Gender).NotNull().IsInEnum();
        RuleFor(x => x.DateOfBirth).NotNull();
        RuleFor(x => x.DrugAllergy).NotEmpty();
        RuleForEach(x => x.Tags)
            .Must(t => string.IsNullOrWhiteSpace(t) || t.Trim().Length <= TagSync.MaxTagLength)
            .WithMessage($"Tags must be {TagSync.MaxTagLength} characters or fewer.");
    }
}
