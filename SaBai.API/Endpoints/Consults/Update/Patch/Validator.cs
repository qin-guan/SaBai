using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.Consults.Update.Patch;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.ReferralSummary).MaximumLength(255);
        RuleFor(x => x.ReferralNotes).MaximumLength(2000);
    }
}
