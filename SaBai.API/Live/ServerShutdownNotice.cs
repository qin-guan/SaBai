namespace SaBai.API.Live;

/// <summary>
/// The last event on <c>GET /live/stream</c>: the API is going offline for an update, so the
/// client should keep what it has and reconnect rather than treat the drop as a fault.
/// </summary>
/// <remarks>
/// The limit is a promise to users, so it lives here once. Deploys are expected to finish inside it.
/// </remarks>
public sealed record ServerShutdownNotice(int ExpectedDowntimeSeconds)
{
    public const string EventName = "shutdown";
    public const int DowntimeSeconds = 30;

    public static ServerShutdownNotice Default { get; } = new(DowntimeSeconds);
}
