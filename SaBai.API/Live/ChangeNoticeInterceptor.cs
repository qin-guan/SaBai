using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SaBai.API.Live;

/// <summary>
/// Notes which <see cref="DataAreas"/> each request's saves touch. The notes are published by
/// <see cref="ChangeNoticeMiddleware"/> once the response is complete: by then the save (and any
/// transaction around it) is committed, so a client that reloads on the notice reads the new data.
/// Saves made outside a request (background workers) are not announced.
/// </summary>
public sealed class ChangeNoticeInterceptor(IHttpContextAccessor http) : SaveChangesInterceptor
{
    private static readonly object ItemsKey = new();

    public override InterceptionResult<int> SavingChanges(
        DbContextEventData eventData,
        InterceptionResult<int> result
    )
    {
        Note(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default
    )
    {
        Note(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    /// <summary>The areas this request's saves touched so far (empty when none).</summary>
    public static IReadOnlyCollection<string> AreasOf(HttpContext context) =>
        context.Items.TryGetValue(ItemsKey, out var areas) && areas is HashSet<string> set
            ? set
            : [];

    private void Note(DbContext? db)
    {
        if (db is null || http.HttpContext is not { } context)
        {
            return;
        }

        foreach (var entry in db.ChangeTracker.Entries())
        {
            if (
                entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
                && DataAreas.Of(entry.Metadata.ClrType) is { } area
            )
            {
                if (!context.Items.TryGetValue(ItemsKey, out var noted))
                {
                    context.Items[ItemsKey] = noted = new HashSet<string>(StringComparer.Ordinal);
                }

                ((HashSet<string>)noted!).Add(area);
            }
        }
    }
}

/// <summary>Publishes the areas a request changed (see <see cref="ChangeNoticeInterceptor"/>) after it succeeded.</summary>
public sealed class ChangeNoticeMiddleware(RequestDelegate next, ChangeHub hub)
{
    public Task InvokeAsync(HttpContext context)
    {
        context.Response.OnCompleted(() =>
        {
            if (context.Response.StatusCode < StatusCodes.Status400BadRequest)
            {
                hub.Publish(ChangeNoticeInterceptor.AreasOf(context));
            }

            return Task.CompletedTask;
        });
        return next(context);
    }
}
