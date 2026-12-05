using FastEndpoints;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Auth;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Endpoints.Auth.Users.BulkCreate.Post;

public sealed class Endpoint(UserManager<StaffUser> users, AppDbContext db)
    : Endpoint<Request, Response>
{
    public override void Configure()
    {
        Post("/auth/users/bulk");
        Roles(StaffRoles.Admin);
        Summary(s =>
        {
            s.Summary = "Create several staff users";
            s.Description =
                "All or nothing: if any row is rejected, no account is created and the "
                + "response lists every rejected row as users[index].";
        });
    }

    public override async Task HandleAsync(Request req, CancellationToken ct)
    {
        // One transaction for the batch: rows see the rows before them, so a username
        // or email repeated within the batch is rejected like one that already exists.
        var strategy = db.Database.CreateExecutionStrategy();
        var (created, failures) = await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var created = new List<StaffUser>(req.Users.Count);
            var failures = new List<ValidationFailure>();
            for (var i = 0; i < req.Users.Count; i++)
            {
                var (user, error) = await CreateAsync(req.Users[i], ct);
                if (user is not null)
                {
                    created.Add(user);
                }
                else
                {
                    failures.Add(new ValidationFailure($"users[{i}]", error));
                }
            }

            if (failures.Count > 0)
            {
                await transaction.RollbackAsync(ct);
                return (created, failures);
            }

            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return (created, failures);
        });

        if (failures.Count > 0)
        {
            ValidationFailures.AddRange(failures);
            ThrowIfAnyErrors();
        }

        var ids = created.Select(x => x.Id).ToList();
        var byId = (
            await UserResponse.ListAsync(db, db.Users.Where(x => ids.Contains(x.Id)), ct)
        ).ToDictionary(x => x.Id);
        await Send.OkAsync(new Response(ids.Select(id => byId[id]).ToList()), ct);
    }

    private async Task<(StaffUser? User, string? Error)> CreateAsync(
        Create.Post.Request row,
        CancellationToken ct
    )
    {
        var userName = row.UserName.Trim();
        var email = string.IsNullOrWhiteSpace(row.Email) ? null : row.Email.Trim();
        if (email is not null && await users.FindByEmailAsync(email) is not null)
        {
            return (null, "A user with this email already exists.");
        }

        var user = new StaffUser
        {
            Id = Guid.CreateVersion7(),
            UserName = userName,
            Email = email,
            EmailConfirmed = email is not null,
            Nickname = string.IsNullOrWhiteSpace(row.Nickname) ? userName : row.Nickname.Trim(),
            CreatedAt = DateTimeOffset.UtcNow,
        };
        var result = await users.CreateAsync(user, row.Password);
        if (!result.Succeeded)
        {
            return (null, string.Join(" ", result.Errors.Select(x => x.Description)));
        }

        var roles = row.Roles is { Count: > 0 } ? row.Roles.Distinct() : [StaffRoles.Member];
        (await users.AddToRolesAsync(user, roles)).ThrowIfFailed();

        if (row.Tags is not null)
        {
            // Saved per row so a tag new to this batch is found, not added twice, by the next row.
            await TagSync.SyncStaffUserTagsAsync(db, user.Id, row.Tags, ct);
            await db.SaveChangesAsync(ct);
        }

        return (user, null);
    }
}
