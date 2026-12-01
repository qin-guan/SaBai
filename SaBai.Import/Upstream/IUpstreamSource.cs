namespace SaBai.Import.Upstream;

/// <summary>
/// Where upstream records come from: a running project-sabai site through its read-only tRPC
/// queries (<see cref="TrpcUpstreamSource"/>), or upstream's Postgres database read directly in a
/// read-only transaction (<see cref="DatabaseUpstreamSource"/>). Both produce the same shapes, so
/// the import itself does not depend on the source.
/// </summary>
public interface IUpstreamSource
{
    /// <summary>For the console, without secrets.</summary>
    string Description { get; }

    /// <summary>Whether <see cref="ReadFileAsync"/> can return file contents.</summary>
    bool CanReadFiles { get; }

    /// <summary>Everything the data phase reads.</summary>
    Task<UpstreamSnapshot> FetchSnapshotAsync(Action<string> log, CancellationToken ct);

    /// <summary>Patients, with what the media phase needs (photo id or URL, Rekognition face id).</summary>
    Task<IReadOnlyList<UpPatient>> ListPatientsAsync(CancellationToken ct);

    /// <summary>The patient's files that are not deleted.</summary>
    Task<IReadOnlyList<UpFile>> ListFilesAsync(int patientId, CancellationToken ct);

    /// <summary>The contents of a file listed by <see cref="ListFilesAsync"/>, at most <paramref name="maxBytes"/>.</summary>
    Task<byte[]> ReadFileAsync(UpFile file, long maxBytes, CancellationToken ct);

    /// <summary>A line for the end of the run (e.g. requests sent), or null.</summary>
    string? Summary { get; }
}

/// <summary>Reads upstream through its allowlisted tRPC queries; files from the presigned links it returns.</summary>
public sealed class TrpcUpstreamSource(UpstreamClient client, MediaDownloader downloader) : IUpstreamSource
{
    public string Description => $"{new UriBuilder(client.BaseUrl) { UserName = "", Password = "" }.Uri} (tRPC queries)";

    public bool CanReadFiles => true;

    public string? Summary => $"Upstream requests sent: {client.RequestCount} (all GET queries).";

    public async Task<UpstreamSnapshot> FetchSnapshotAsync(Action<string> log, CancellationToken ct) =>
        await UpstreamSnapshot.FetchAsync(client, log, ct);

    public async Task<IReadOnlyList<UpPatient>> ListPatientsAsync(CancellationToken ct) =>
        await client.QueryAsync<List<UpPatient>>(UpstreamClient.Procedures.PatientsList, null, ct);

    public async Task<IReadOnlyList<UpFile>> ListFilesAsync(int patientId, CancellationToken ct) =>
        await client.QueryAsync<List<UpFile>?>(UpstreamClient.Procedures.FilesByPatient, new { patientId }, ct) ?? [];

    public Task<byte[]> ReadFileAsync(UpFile file, long maxBytes, CancellationToken ct) =>
        Uri.TryCreate(file.FileUrl, UriKind.Absolute, out var url)
            ? downloader.GetAsync(url, maxBytes, ct)
            : throw new MediaDownloadException("upstream gave no usable download link");
}
