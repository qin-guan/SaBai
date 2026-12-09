using FastEndpoints;
using FluentValidation;
using FeedbackEntry = SaBai.API.Domain.Feedback;

namespace SaBai.API.Endpoints.Feedback.Save.Put;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Action)
            .NotEmpty()
            .MaximumLength(FeedbackEntry.MaxActionLength)
            .Matches("^[a-z0-9][a-z0-9.-]*$");
        RuleFor(x => x.Rating).InclusiveBetween(FeedbackEntry.MinRating, FeedbackEntry.MaxRating);
        RuleFor(x => x.Comment).MaximumLength(FeedbackEntry.MaxCommentLength);
    }
}
