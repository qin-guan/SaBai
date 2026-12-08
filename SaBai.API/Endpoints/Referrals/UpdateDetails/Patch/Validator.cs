using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.Referrals.UpdateDetails.Patch;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.ReferredFor).NotEmpty().MaximumLength(2000);
        RuleFor(x => x.ReferralNotes).MaximumLength(2000);
        RuleFor(x => x.Priority).IsInEnum();
        RuleFor(x => x.RecommendedFacility).MaximumLength(255);
    }
}
