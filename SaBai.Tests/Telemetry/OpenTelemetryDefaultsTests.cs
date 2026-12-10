using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace SaBai.Tests.Telemetry;

public sealed class OpenTelemetryDefaultsTests
{
    [Test]
    [Arguments("https://otlp.nr-data.net", true)]
    [Arguments("https://otlp.eu01.nr-data.net:4318", true)]
    [Arguments("https://gov-otlp.nr-data.net", true)]
    [Arguments("https://otlp.example.com", false)]
    [Arguments("http://collector:4317", false)]
    [Arguments(null, false)]
    [Arguments("", false)]
    public async Task IsNewRelicEndpoint_DetectsKnownHosts(string? endpoint, bool expected)
    {
        await Assert.That(OpenTelemetryDefaults.IsNewRelicEndpoint(endpoint)).IsEqualTo(expected);
    }

    [Test]
    public async Task RecommendedExportSettings_ForNewRelic_IncludesNewRelicDefaults()
    {
        var settings = OpenTelemetryDefaults.RecommendedExportSettings(
            Config(("OTEL_EXPORTER_OTLP_ENDPOINT", "https://otlp.nr-data.net"))
        );

        await Assert.That(settings["OTEL_EXPORTER_OTLP_PROTOCOL"]).IsEqualTo("http/protobuf");
        await Assert
            .That(settings["OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE"])
            .IsEqualTo("delta");
        await Assert
            .That(settings["OTEL_EXPORTER_OTLP_METRICS_DEFAULT_HISTOGRAM_AGGREGATION"])
            .IsEqualTo("base2_exponential_bucket_histogram");
        await Assert.That(settings["OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT"]).IsEqualTo("4095");
        await Assert.That(settings["OTEL_EXPORTER_OTLP_COMPRESSION"]).IsEqualTo("gzip");
    }

    [Test]
    public async Task RecommendedExportSettings_ForNonNewRelic_SkipsNewRelicOnlyVariables()
    {
        var settings = OpenTelemetryDefaults.RecommendedExportSettings(
            Config(("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4317"))
        );

        await Assert.That(settings.ContainsKey("OTEL_EXPORTER_OTLP_PROTOCOL")).IsFalse();
        await Assert
            .That(settings.ContainsKey("OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE"))
            .IsFalse();
        await Assert.That(settings["OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT"]).IsEqualTo("4095");
        await Assert.That(settings["OTEL_EXPORTER_OTLP_COMPRESSION"]).IsEqualTo("gzip");
    }

    [Test]
    public async Task RecommendedExportSettings_WithoutEndpoint_IsEmpty()
    {
        var settings = OpenTelemetryDefaults.RecommendedExportSettings(Config());
        await Assert.That(settings).IsEmpty();
    }

    [Test]
    [NotInParallel]
    public async Task ApplyOtlpExportDefaults_DoesNotOverrideExistingVariables()
    {
        const string protocol = "OTEL_EXPORTER_OTLP_PROTOCOL";
        const string temporality = "OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE";
        var previousProtocol = Environment.GetEnvironmentVariable(protocol);
        var previousTemporality = Environment.GetEnvironmentVariable(temporality);
        try
        {
            Environment.SetEnvironmentVariable(protocol, "grpc");
            Environment.SetEnvironmentVariable(temporality, "cumulative");

            OpenTelemetryDefaults.ApplyOtlpExportDefaults(
                Config(("OTEL_EXPORTER_OTLP_ENDPOINT", "https://otlp.nr-data.net"))
            );

            await Assert.That(Environment.GetEnvironmentVariable(protocol)).IsEqualTo("grpc");
            await Assert
                .That(Environment.GetEnvironmentVariable(temporality))
                .IsEqualTo("cumulative");
        }
        finally
        {
            Environment.SetEnvironmentVariable(protocol, previousProtocol);
            Environment.SetEnvironmentVariable(temporality, previousTemporality);
        }
    }

    private static IConfiguration Config(params (string Key, string? Value)[] pairs) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(pairs.ToDictionary(p => p.Key, p => p.Value))
            .Build();
}
