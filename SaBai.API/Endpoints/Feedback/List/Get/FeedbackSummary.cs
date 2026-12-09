namespace SaBai.API.Endpoints.Feedback.List.Get;

public static class FeedbackSummary
{
    /// <summary>One summary per action, the lowest average first so what needs work is on top.</summary>
    public static List<ActionSummary> Summarise(
        IEnumerable<(string Action, int Rating, bool HasComment)> rows
    ) =>
        rows.GroupBy(x => x.Action)
            .Select(g =>
            {
                var byRating = new int[Domain.Feedback.MaxRating];
                foreach (var row in g)
                {
                    byRating[row.Rating - 1]++;
                }

                return new ActionSummary(
                    g.Key,
                    g.Count(),
                    Math.Round((decimal)g.Average(x => x.Rating), 1),
                    [.. byRating],
                    g.Count(x => x.HasComment)
                );
            })
            .OrderBy(x => x.Average)
            .ThenByDescending(x => x.Count)
            .ThenBy(x => x.Action, StringComparer.Ordinal)
            .ToList();
}
