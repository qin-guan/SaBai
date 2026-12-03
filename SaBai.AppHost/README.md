# SaBai.AppHost

`aspire run` starts everything locally. `aspire publish` writes a Docker Compose
stack (`docker-compose.yaml` plus a `.env` of parameters) in one of two layouts,
chosen with `Publish:Target`.

| Target                  | Postgres                         | Object storage                         | Telemetry                  | Qdrant, API, frontend |
| ----------------------- | -------------------------------- | -------------------------------------- | -------------------------- | --------------------- |
| `self-hosted` (default) | `postgres` container (+ pgAdmin) | `fs` RustFS container                  | Aspire dashboard container | Compose               |
| `hosted`                | managed (Neon, Supabase, RDS...) | managed S3 (AWS S3, Cloudflare R2...) | your own OTLP endpoint     | Compose               |

## Self-hosted

```bash
aspire publish
```

## Hosted Postgres and S3

```bash
aspire publish -o aspire-output-hosted -- --Publish:Target=hosted
```

`Publish__Target=hosted aspire publish ...` works too. Fill in the generated `.env`:

| Parameter          | Value                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `SABAI`            | Npgsql connection string to an existing database, e.g. `Host=...;Port=5432;Database=sabai;Username=...;Password=...;SSL Mode=Require` |
| `STORAGEENDPOINT`  | S3 endpoint, e.g. `https://s3.ap-southeast-1.amazonaws.com` or `https://<account>.r2.cloudflarestorage.com`                  |
| `STORAGEACCESSKEY` | Access key ID                                                                                                               |
| `STORAGESECRETKEY` | Secret access key                                                                                                           |
| `STORAGEBUCKET`    | Bucket name; empty means `sabai`                                                                                            |
| `STORAGEREGION`    | Signing region: the bucket's AWS region, or `auto` for R2; empty means `us-east-1`                                          |
| `OTLPENDPOINT`     | OTLP endpoint URL, e.g. `http://collector:4317` or `https://otlp.example.com`; empty turns telemetry export off              |
| `OTLPPROTOCOL`     | `grpc` or `http/protobuf`; empty means `grpc`                                                                               |
| `OTLPHEADERS`      | Comma-separated `key=value` request headers, e.g. `Authorization=Bearer <token>`; empty for none                            |

The hosted stack has no Aspire dashboard. The API sends its traces, metrics and
logs to `OTLPENDPOINT` (a collector, Grafana Cloud, Honeycomb, ...).

Nothing is provisioned on the hosted services. The API applies its EF Core
migrations on startup, so the database user must be able to create tables. The
bucket is created only if it does not exist, so keys limited to an existing
bucket are enough. Storage connection-string values cannot contain `;`.
