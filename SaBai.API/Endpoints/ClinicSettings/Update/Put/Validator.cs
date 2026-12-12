using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.ClinicSettings.Update.Put;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.FixedVillageCodeId)
            .NotNull()
            .NotEqual(Guid.Empty)
            .WithMessage("Choose the village to use for every registration.")
            .When(x => x.FixedVillageEnabled);
    }
}
