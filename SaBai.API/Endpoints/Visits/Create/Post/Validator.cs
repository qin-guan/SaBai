using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Visits.Create.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).ClientId();
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.VillageCodeId).NotEmpty();
        RuleFor(x => x.RegistrationRemarks)
            .Must(VisitRemarks.IsWithinLimit)
            .WithMessage(
                $"Registration remarks must be {VisitRemarks.MaxLength} characters or fewer."
            );
        RuleFor(x => x.Status).NotEmpty().MaximumLength(100).When(x => x.Status is not null);
    }
}
