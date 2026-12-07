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

    /// <summary>
    /// The patient's files. The tRPC source returns only files that are not deleted; the database
    /// source also returns soft-deleted ones (<see cref="UpFile.IsDeleted"/>), which are imported flagged deleted.
    /// </summary>
    Task<IReadOnlyList<UpFile>> ListFilesAsync(int patientId, CancellationToken ct);

    /// <summary>The mouth photos and attachments the dental consultations link (the media phase links them to the copied files).</summary>
    Task<UpDentalFileLinks> ListDentalFileLinksAsync(CancellationToken ct);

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

    // The data phase reads every visit's dental record and attachments; the media phase of the same
    // run reuses what it found instead of asking again.
    private UpDentalFileLinks? _links;

    public async Task<UpstreamSnapshot> FetchSnapshotAsync(Action<string> log, CancellationToken ct)
    {
        var snapshot = await UpstreamSnapshot.FetchAsync(client, log, ct);
        _links = snapshot.DentalFileLinks();
        return snapshot;
    }

    public async Task<UpDentalFileLinks> ListDentalFileLinksAsync(CancellationToken ct)
    {
        if (_links is not null)
        {
            return _links;
        }

        // Media phase on its own: ask per visit (what the data phase would have done).
        var visits = await client.QueryIfAvailableAsync<List<UpVisit>>(UpstreamClient.Procedures.VisitsList, null, ct) ?? [];
        var found = await Task.WhenAll(visits.Select(async visit =>
        {
            var dental = await client.QueryIfAvailableAsync<UpDental>(UpstreamClient.Procedures.DentalByVisit, new { visitId = visit.Id }, ct);
            var files = await client.QueryIfAvailableAsync<List<UpFile>>(UpstreamClient.Procedures.FilesByVisit, new { visitId = visit.Id }, ct) ?? [];
            return (visit.Id, dental, files);
        }));
        return _links = new UpDentalFileLinks(
            [.. found.Where(x => x.dental?.MouthPhotoFileId is not null)
                .Select(x => new UpDentalMouthPhoto(x.dental!.Id, x.Id, x.dental.MouthPhotoFileId!.Value))],
            [.. found.SelectMany(x => x.files.Select(f => new UpDentalAttachment(x.Id, f.Id)))]
        );
    }

    // A route this upstream does not implement reads as empty; the client logs it once and does not ask again.
    public async Task<IReadOnlyList<UpPatient>> ListPatientsAsync(CancellationToken ct) =>
        await client.QueryIfAvailableAsync<List<UpPatient>>(UpstreamClient.Procedures.PatientsList, null, ct) ?? [];

    public async Task<IReadOnlyList<UpFile>> ListFilesAsync(int patientId, CancellationToken ct) =>
        await client.QueryIfAvailableAsync<List<UpFile>>(UpstreamClient.Procedures.FilesByPatient, new { patientId }, ct) ?? [];

    public Task<byte[]> ReadFileAsync(UpFile file, long maxBytes, CancellationToken ct) =>
        Uri.TryCreate(file.FileUrl, UriKind.Absolute, out var url)
            ? downloader.GetAsync(url, maxBytes, ct)
            : throw new MediaDownloadException("upstream gave no usable download link");
}
