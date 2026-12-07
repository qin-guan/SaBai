using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.Referrals.Create.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).ClientId();
        RuleFor(x => x.ConsultId).NotEmpty();
        RuleFor(x => x.ReferredFor).NotEmpty();
        RuleFor(x => x.ReferralSummary).MaximumLength(255);
        RuleFor(x => x.ReferralRunId).NotEmpty().When(x => x.ReferralRunId is not null);
    }
}
