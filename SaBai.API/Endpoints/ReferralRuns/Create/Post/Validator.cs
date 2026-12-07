using FastEndpoints;
using FluentValidation;
using SaBai.API.Data;

namespace SaBai.API.Endpoints.ReferralRuns.Create.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).ClientId();
        RuleFor(x => x.Date)
            .Must(date => ReferralRunRules.IsAllowedDate(date))
            .WithMessage(ReferralRunRules.PastDateMessage);
    }
}
