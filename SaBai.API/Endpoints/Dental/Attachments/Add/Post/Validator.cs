using FastEndpoints;
using FluentValidation;

namespace SaBai.API.Endpoints.Dental.Attachments.Add.Post;

public sealed class Validator : Validator<Request>
{
    public Validator()
    {
        RuleFor(x => x.VisitId).NotEmpty();
        RuleFor(x => x.FileId).NotEmpty();
    }
}
