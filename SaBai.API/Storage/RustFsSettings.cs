namespace SaBai.API.Storage;

/// <summary>
/// S3-compatible settings for the bucket referenced by the AppHost: RustFS when self-hosted,
/// or a managed service such as AWS S3 or Cloudflare R2.
/// </summary>
public sealed class RustFsSettings
{
    public const string SectionName = "Storage";

    public string Bucket { get; set; } = "sabai";

    public string Region { get; set; } = "us-east-1";

    public string Endpoint { get; set; } = "";

    public string AccessKey { get; set; } = "";

    public string SecretKey { get; set; } = "";
}
