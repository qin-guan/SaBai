using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.Auth.Users.BulkCreate.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.Users)
            .NotEmpty()
            .Must(x => x is null || x.Count <= Request.MaxUsers)
            .WithMessage($"Create at most {Request.MaxUsers} users at a time.");
        RuleForEach(x => x.Users).SetValidator(new Create.Post.Validator());
    }
}
