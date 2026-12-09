using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.Notifications.Read.Post;

public sealed class Validator : Validator<Request>
{
    public const int MaxIds = 200;

    public Validator()
    {
        RuleFor(x => x.Ids).Must(x => x!.Count <= MaxIds).When(x => x.Ids is not null);
    }
}
