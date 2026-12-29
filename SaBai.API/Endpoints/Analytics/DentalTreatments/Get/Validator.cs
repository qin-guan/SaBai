using FastEndpoints;
using FluentValidation;
using DailyEndpoint = SaBai.API.Endpoints.Analytics.Daily.Get.Endpoint;

namespace SaBai.API.Endpoints.Analytics.DentalTreatments.Get;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.UtcOffsetMinutes)
            .InclusiveBetween(-14 * 60, 14 * 60)
            .When(x => x.UtcOffsetMinutes is not null);
        RuleFor(x => x.To)
            .GreaterThanOrEqualTo(x => x.From)
            .When(x => x.From is not null && x.To is not null)
            .WithMessage("'to' must not be before 'from'.");
        RuleFor(x => x)
            .Must(x => x.To!.Value.DayNumber - x.From!.Value.DayNumber < DailyEndpoint.MaxDays)
            .When(x => x.From is not null && x.To is not null)
            .WithName("to")
            .WithMessage($"The range can span at most {DailyEndpoint.MaxDays} days.");
    }
}
