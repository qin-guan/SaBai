using Aspire.Hosting.ApplicationModel;
using Aspire.Hosting.Docker.Resources.ServiceNodes;
using Projects;

var builder = DistributedApplication.CreateBuilder(args);

// `aspire publish` targets one of two layouts, picked with Publish:Target:
//   self-hosted (default) Postgres and RustFS run as containers next to the API.
//   hosted                Postgres and S3-compatible storage are managed services
//                         (Neon, Supabase, RDS, ...; AWS S3, Cloudflare R2, ...);
//                         their connection details are deployment parameters.
//                         Telemetry goes to your own OTLP endpoint instead of a
//                         bundled Aspire dashboard.
// Qdrant, the API and the frontend run in Docker Compose either way. For example:
//   aspire publish -o aspire-output-hosted -- --Publish:Target=hosted
//   Publish__Target=hosted aspire publish -o aspire-output-hosted
var useHostedServices =
    builder.ExecutionContext.IsPublishMode
    && (builder.Configuration["Publish:Target"] ?? "self-hosted") switch
    {
        "self-hosted" => false,
        "hosted" => true,
        var target => throw new InvalidOperationException(
            $"Unknown Publish:Target '{target}'. Use 'self-hosted' or 'hosted'."
        ),
    };

var qdrant = builder.AddQdrant("qdrant").WithDataVolume();

var api = builder.AddProject<SaBai_API>("api").WithReference(qdrant);
if (useHostedServices)
{
    AddHostedServices(builder, api);
}
else
{
    AddSelfHostedServices(builder, api);
}
api.WithHttpHealthCheck("/health");

if (builder.ExecutionContext.IsPublishMode)
{
    // Deployments start with one admin account; everyone else is added from the
    // admin pages. The password is only used if the account has none yet.
    api.WithEnvironment(
            "Auth__BootstrapAdmin__UserName",
            builder.AddParameter("adminUserName", "admin")
        )
        .WithEnvironment(
            "Auth__BootstrapAdmin__Password",
            builder.AddParameter("adminPassword", secret: true)
        )
        // Web Push (VAPID) keys. Notifications stay off while these are empty;
        // generate a pair with `npx web-push generate-vapid-keys`.
        .WithEnvironment("Push__Subject", builder.AddParameter("pushSubject", ""))
        .WithEnvironment("Push__PublicKey", builder.AddParameter("pushPublicKey", ""))
        .WithEnvironment(
            "Push__PrivateKey",
            builder.AddParameter("pushPrivateKey", "", secret: true)
        );
}
else
{
    // Local runs and tests get the demo staff (admin, doctor, pharmacist,
    // registration; password "Password1!"). Opt out with --Auth:SeedDemoUsers=false.
    api.WithEnvironment(
        "Auth__SeedDemoUsers",
        builder.Configuration["Auth:SeedDemoUsers"] is "false" or "0" ? "false" : "true"
    );
    if (builder.Configuration["Auth:SecurityStampValidationMinutes"] is { } interval)
    {
        api.WithEnvironment("Auth__SecurityStampValidationMinutes", interval);
    }

    // Notifications are off locally unless a VAPID key pair is passed in, for example
    // --Push:Subject=mailto:you@example.org --Push:PublicKey=... --Push:PrivateKey=...
    foreach (var key in new[] { "Subject", "PublicKey", "PrivateKey" })
    {
        if (builder.Configuration[$"Push:{key}"] is { Length: > 0 } value)
        {
            api.WithEnvironment($"Push__{key}", value);
        }
    }
}

var apiHttp = api.GetEndpoint("http");

if (!builder.ExecutionContext.IsPublishMode)
{
    builder
        .AddNextJsApp("frontend", "../SaBai.Web")
        .WithPnpm(false)
        // Keep the system CAs alongside the dev cert so pnpm can still reach the npm registry.
        .WithCertificateTrustScope(CertificateTrustScope.System)
        .WithEnvironment("API_URL", apiHttp)
        .WithHttpEndpoint(port: 3000, env: "PORT")
        .WaitFor(api);

    var frontendNuxt = builder
        .AddJavaScriptApp("frontend-nuxt", "../SaBai.Web.Nuxt", "dev")
        .WithPnpm(false)
        .WithCertificateTrustScope(CertificateTrustScope.System)
        .WithEnvironment("NUXT_API_URL", apiHttp)
        .WithHttpEndpoint(port: 3300, env: "PORT")
        .WaitFor(api);
    // Local RUM only when New Relic Browser values are passed on the command line
    // (or in appsettings), e.g. --NewRelic:Browser:LicenseKey=NRJS-...
    AddNewRelicBrowserFromConfiguration(builder, frontendNuxt);
}

if (builder.ExecutionContext.IsPublishMode)
{
    var compose = builder.AddDockerComposeEnvironment("compose");
    if (useHostedServices)
    {
        compose.WithDashboard(enabled: false);
    }
    else
    {
        compose.WithDashboard(dashboard => dashboard.WithHostPort(18888));
    }

    qdrant.PublishAsDockerComposeService(
        (_, service) =>
        {
            service.Name = "qdrant";
            service.Ports = ["6333:6333", "6334:6334"];
        }
    );

    api.PublishAsDockerComposeService(
        (_, service) =>
        {
            service.Name = "api";
            service.Image = null;
            service.Ports = ["8080:8080"];
            service.Build = new Build { Context = ".", Dockerfile = "SaBai.API/Dockerfile" };
        }
    );

    // Build from the repo root so pnpm can resolve the SDK workspace package.
    var frontend = builder
        .AddDockerfile("frontend", "..", "SaBai.Web.Nuxt/Dockerfile")
        .WithEnvironment("NUXT_API_URL", apiHttp)
        .WithEnvironment("PORT", "3000")
        .WithEnvironment("HOSTNAME", "0.0.0.0")
        .WithHttpEndpoint(port: 3000, targetPort: 3000)
        .WaitFor(api);
    if (!useHostedServices)
    {
        frontend.WithOtlpExporter();
    }
    else
    {
        // Hosted: Browser RUM config is public runtimeConfig on the Nuxt app.
        AddNewRelicBrowserParameters(builder, frontend);
    }

    frontend.PublishAsDockerComposeService(
        (_, service) =>
        {
            service.Name = "frontend";
            service.Image = null;
            service.Ports = ["3000:3000"];
            service.Build = new Build { Context = ".", Dockerfile = "SaBai.Web.Nuxt/Dockerfile" };
        }
    );
}

builder.Build().Run();

// Postgres (with pgAdmin) and RustFS as containers: local runs, tests, and the
// default self-hosted publish.
static void AddSelfHostedServices(
    IDistributedApplicationBuilder builder,
    IResourceBuilder<ProjectResource> api
)
{
    var postgres = builder
        .AddPostgres("postgres")
        .WithDataVolume()
        .WithPgAdmin(pgAdmin =>
        {
            if (builder.ExecutionContext.IsPublishMode)
            {
                // WithPgAdmin excludes this development tool from publishing by default.
                pgAdmin
                    .PublishAsContainer()
                    .PublishAsDockerComposeService(
                        (_, service) =>
                        {
                            service.Name = "pgadmin";
                            service.Ports = ["5050:80"];
                        }
                    );
            }
        });
    var db = postgres.AddDatabase("sabai");

    var rustFsAccessKey = builder.AddParameter("rustFsAccessKey", "rustfsadmin");
    var rustFsSecretKey = builder.AddParameter("rustFsSecretKey", "rustfsadmin", secret: true);
    var rustFs = builder
        .AddContainer("fs", "rustfs/rustfs", "latest")
        .WithHttpEndpoint(targetPort: 9000, name: "s3")
        .WithHttpEndpoint(targetPort: 9001, name: "console")
        .WithEnvironment("RUSTFS_VOLUMES", "/data/rustfs0")
        .WithEnvironment("RUSTFS_ADDRESS", "0.0.0.0:9000")
        .WithEnvironment("RUSTFS_CONSOLE_ADDRESS", "0.0.0.0:9001")
        .WithEnvironment("RUSTFS_CONSOLE_ENABLE", "true")
        .WithEnvironment("RUSTFS_CORS_ALLOWED_ORIGINS", "*")
        .WithEnvironment("RUSTFS_CONSOLE_CORS_ALLOWED_ORIGINS", "*")
        .WithEnvironment("RUSTFS_ACCESS_KEY", rustFsAccessKey)
        .WithEnvironment("RUSTFS_SECRET_KEY", rustFsSecretKey)
        .WithEnvironment("RUSTFS_OBS_LOGGER_LEVEL", "info")
        .WithVolume("fs-data", "/data")
        .WithVolume("fs-logs", "/app/logs");
    var s3 = rustFs.GetEndpoint("s3");

    api.WithReference(db)
        .WithReference(s3)
        .WithEnvironment(
            "ConnectionStrings__fs-sabai",
            ReferenceExpression.Create(
                $"Endpoint={s3};AccessKey={rustFsAccessKey};SecretKey={rustFsSecretKey};Bucket=sabai"
            )
        )
        .WaitFor(db)
        .WaitFor(rustFs);

    if (builder.ExecutionContext.IsPublishMode)
    {
        postgres.PublishAsDockerComposeService(
            (_, service) =>
            {
                service.Name = "postgres";
                service.AddEnvironmentalVariable("POSTGRES_DB", "sabai");
            }
        );

        rustFs.PublishAsDockerComposeService(
            (_, service) =>
            {
                service.Name = "fs";
                service.Ports = ["9001:9001"];
            }
        );
    }
}

// Managed Postgres and S3-compatible storage (Publish:Target=hosted). Nothing is
// provisioned: the database and the bucket must already exist, and the API only
// needs read/write access to them (no CREATE DATABASE or CreateBucket rights).
static void AddHostedServices(
    IDistributedApplicationBuilder builder,
    IResourceBuilder<ProjectResource> api
)
{
    // A full Npgsql connection string for an existing database, for example
    // Host=...;Port=5432;Database=sabai;Username=...;Password=...;SSL Mode=Require
    // The API applies its EF Core migrations to it on startup.
    var db = builder.AddConnectionString("sabai");

    var endpoint = builder
        .AddParameter("storageEndpoint")
        .WithDescription(
            "S3 endpoint URL, e.g. https://s3.ap-southeast-1.amazonaws.com or https://<account>.r2.cloudflarestorage.com"
        );
    var accessKey = builder.AddParameter("storageAccessKey");
    var secretKey = builder.AddParameter("storageSecretKey", secret: true);
    var bucket = builder
        .AddParameter("storageBucket", "sabai")
        .WithDescription("An existing bucket the access key can read and write.");
    var region = builder
        .AddParameter("storageRegion", "us-east-1")
        .WithDescription("Signing region: the bucket's AWS region, or 'auto' for Cloudflare R2.");

    api.WithReference(db)
        .WithEnvironment(
            "ConnectionStrings__fs-sabai",
            ReferenceExpression.Create(
                $"Endpoint={endpoint};AccessKey={accessKey};SecretKey={secretKey};Bucket={bucket};Region={region}"
            )
        );

    // Telemetry goes to an OTLP endpoint of your choosing (a collector, New Relic,
    // Grafana Cloud, Honeycomb, ...) rather than a bundled dashboard. The API
    // exports nothing while the endpoint is empty. Pointing at New Relic
    // (*.nr-data.net) auto-applies New Relic's OTLP defaults (HTTP/protobuf,
    // delta metrics, exponential histograms, gzip, attribute limits).
    var otlpEndpoint = builder
        .AddParameter("otlpEndpoint", "")
        .WithDescription(
            "OTLP endpoint URL, e.g. https://otlp.nr-data.net (New Relic), http://collector:4317, or https://otlp.example.com. Empty turns telemetry export off."
        );
    var otlpProtocol = builder
        .AddParameter("otlpProtocol", "")
        .WithDescription(
            "'grpc' or 'http/protobuf'. Empty means grpc, except New Relic endpoints which default to http/protobuf."
        );
    var otlpHeaders = builder
        .AddParameter("otlpHeaders", "", secret: true)
        .WithDescription(
            "Comma-separated key=value request headers, e.g. api-key=<NEW_RELIC_LICENSE_KEY> or Authorization=Bearer <token>."
        );

    api.WithEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", otlpEndpoint)
        .WithEnvironment("OTEL_EXPORTER_OTLP_PROTOCOL", otlpProtocol)
        .WithEnvironment("OTEL_EXPORTER_OTLP_HEADERS", otlpHeaders)
        .WithEnvironment("OTEL_SERVICE_NAME", "api");
}

/// <summary>
/// New Relic Browser RUM values for the Nuxt frontend (public; from a Browser app's
/// Copy/Paste snippet). Empty keeps RUM off. Distributed tracing is enabled in the
/// agent so browser `/api` calls share a trace with the API's OTLP spans.
/// </summary>
static void AddNewRelicBrowserParameters(
    IDistributedApplicationBuilder builder,
    IResourceBuilder<IResourceWithEnvironment> frontend
)
{
    var accountId = builder
        .AddParameter("newRelicBrowserAccountId", "")
        .WithDescription("New Relic Browser accountID from the Copy/Paste snippet.");
    var trustKey = builder
        .AddParameter("newRelicBrowserTrustKey", "")
        .WithDescription("New Relic Browser trustKey (often the same as accountID).");
    var agentId = builder
        .AddParameter("newRelicBrowserAgentId", "")
        .WithDescription("New Relic Browser agentID from the Copy/Paste snippet.");
    var licenseKey = builder
        .AddParameter("newRelicBrowserLicenseKey", "", secret: true)
        .WithDescription("New Relic Browser licenseKey (NRJS-…) from the Copy/Paste snippet.");
    var applicationId = builder
        .AddParameter("newRelicBrowserApplicationId", "")
        .WithDescription("New Relic Browser applicationID from the Copy/Paste snippet.");
    var beacon = builder
        .AddParameter("newRelicBrowserBeacon", "")
        .WithDescription(
            "Beacon host: bam.nr-data.net (US), bam.eu01.nr-data.net (EU), bam.jp.nr-data.net (JP). Empty means US."
        );

    frontend
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_ACCOUNT_ID", accountId)
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_TRUST_KEY", trustKey)
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_AGENT_ID", agentId)
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_LICENSE_KEY", licenseKey)
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_APPLICATION_ID", applicationId)
        .WithEnvironment("NUXT_PUBLIC_NEW_RELIC_BEACON", beacon);
}

/// <summary>
/// Forwards NewRelic:Browser:* configuration (aspire run / CLI) into the Nuxt public env.
/// </summary>
static void AddNewRelicBrowserFromConfiguration(
    IDistributedApplicationBuilder builder,
    IResourceBuilder<IResourceWithEnvironment> frontend
)
{
    foreach (
        var (configKey, envName) in new[]
        {
            ("NewRelic:Browser:AccountId", "NUXT_PUBLIC_NEW_RELIC_ACCOUNT_ID"),
            ("NewRelic:Browser:TrustKey", "NUXT_PUBLIC_NEW_RELIC_TRUST_KEY"),
            ("NewRelic:Browser:AgentId", "NUXT_PUBLIC_NEW_RELIC_AGENT_ID"),
            ("NewRelic:Browser:LicenseKey", "NUXT_PUBLIC_NEW_RELIC_LICENSE_KEY"),
            ("NewRelic:Browser:ApplicationId", "NUXT_PUBLIC_NEW_RELIC_APPLICATION_ID"),
            ("NewRelic:Browser:Beacon", "NUXT_PUBLIC_NEW_RELIC_BEACON"),
        }
    )
    {
        if (builder.Configuration[configKey] is { Length: > 0 } value)
        {
            frontend.WithEnvironment(envName, value);
        }
    }
}
