using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry.Metrics;

namespace Microsoft.Extensions.Hosting;

/// <summary>
/// OTLP defaults that keep export compatible with common backends, with extra settings when the
/// endpoint is New Relic's native OTLP ingest.
/// </summary>
/// <remarks>
/// New Relic's OTLP guidance (delta temporality, exponential histograms, gzip, HTTP/protobuf,
/// attribute length limits) is applied automatically when
/// <c>OTEL_EXPORTER_OTLP_ENDPOINT</c> points at a New Relic host. Existing environment variables
/// always win so Grafana Cloud and other backends can keep cumulative metrics.
/// </remarks>
public static class OpenTelemetryDefaults
{
    public const string SaBaiMeterName = "SaBai";

    /// <summary>
    /// Fills recommended OTEL_* variables that are still unset. Safe to call before the OTLP
    /// exporter is registered so the SDK picks the values up.
    /// </summary>
    public static void ApplyOtlpExportDefaults(IConfiguration configuration)
    {
        foreach (var (name, value) in RecommendedExportSettings(configuration))
        {
            SetEnvIfUnset(name, value);
        }
    }

    /// <summary>
    /// Recommended OTEL_* settings for the configured endpoint. Empty when export is off.
    /// Existing process environment values are not considered here — callers that mutate the
    /// environment should skip keys that are already set.
    /// </summary>
    public static IReadOnlyDictionary<string, string> RecommendedExportSettings(
        IConfiguration configuration
    )
    {
        var endpoint = configuration["OTEL_EXPORTER_OTLP_ENDPOINT"];
        if (string.IsNullOrWhiteSpace(endpoint))
        {
            return new Dictionary<string, string>();
        }

        var settings = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            // Payload and attribute limits that help every OTLP backend, New Relic included.
            ["OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT"] = "4095",
            ["OTEL_ATTRIBUTE_COUNT_LIMIT"] = "64",
            ["OTEL_EXPORTER_OTLP_COMPRESSION"] = "gzip",
        };

        if (!IsNewRelicEndpoint(endpoint))
        {
            return settings;
        }

        // New Relic prefers discrete HTTP/protobuf over long-lived gRPC across the public internet.
        settings["OTEL_EXPORTER_OTLP_PROTOCOL"] = "http/protobuf";
        // New Relic's metrics pipeline is delta-oriented; cumulative costs more SDK memory and ingest.
        settings["OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE"] = "delta";
        // Exponential histograms map cleanly onto New Relic distributions.
        settings["OTEL_EXPORTER_OTLP_METRICS_DEFAULT_HISTOGRAM_AGGREGATION"] =
            "base2_exponential_bucket_histogram";
        return settings;
    }

    /// <summary>
    /// Whether <paramref name="endpoint"/> is New Relic's native OTLP ingest (US, EU, JP, FedRAMP).
    /// </summary>
    public static bool IsNewRelicEndpoint(string? endpoint)
    {
        if (string.IsNullOrWhiteSpace(endpoint))
        {
            return false;
        }

        return endpoint.Contains("nr-data.net", StringComparison.OrdinalIgnoreCase)
            || endpoint.Contains("newrelic.com", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Prefers delta aggregation for counters and histograms when exporting to New Relic, even if
    /// the environment variables were not set early enough for the exporter to see them.
    /// </summary>
    public static void ConfigureMetricReaderForNewRelic(
        IServiceCollection services,
        IConfiguration configuration
    )
    {
        if (!IsNewRelicEndpoint(configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]))
        {
            return;
        }

        services.Configure<MetricReaderOptions>(options =>
        {
            if (
                string.IsNullOrWhiteSpace(
                    Environment.GetEnvironmentVariable(
                        "OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE"
                    )
                )
            )
            {
                options.TemporalityPreference = MetricReaderTemporalityPreference.Delta;
            }
        });
    }

    private static void SetEnvIfUnset(string name, string value)
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(name)))
        {
            Environment.SetEnvironmentVariable(name, value);
        }
    }
}
