using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Referrals.Create.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).ClientId();
        RuleFor(x => x.ConsultId).NotEmpty().When(x => x.ConsultId is not null);
        RuleFor(x => x.DentalConsultId).NotEmpty().When(x => x.DentalConsultId is not null);
        RuleFor(x => x)
            .Must(x => (x.ConsultId is not null) != (x.DentalConsultId is not null))
            .WithName("consultId")
            .WithMessage("Give exactly one of consultId (medical referral) or dentalConsultId (dental referral).");
        RuleFor(x => x.ReferredFor).NotEmpty();
        RuleFor(x => x.ReferralSummary).MaximumLength(255);
        RuleFor(x => x.RecommendedFacility).MaximumLength(255);
        RuleFor(x => x.Priority).IsInEnum();
        RuleFor(x => x.ReferralRunId).NotEmpty().When(x => x.ReferralRunId is not null);
    }
}
