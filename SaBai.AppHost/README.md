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
| `OTLPENDPOINT`     | OTLP endpoint URL, e.g. `https://otlp.nr-data.net` (New Relic), `http://collector:4317`, or `https://otlp.example.com`; empty turns telemetry export off |
| `OTLPPROTOCOL`     | `grpc` or `http/protobuf`; empty means `grpc` (New Relic endpoints auto-select `http/protobuf`)                             |
| `OTLPHEADERS`      | Comma-separated `key=value` request headers, e.g. `api-key=<NEW_RELIC_LICENSE_KEY>` or `Authorization=Bearer <token>`; empty for none |
| `NEWRELICBROWSERACCOUNTID` / `TRUSTKEY` / `AGENTID` / `LICENSEKEY` / `APPLICATIONID` / `BEACON` | New Relic Browser RUM (Copy/Paste snippet). Empty keeps RUM off. |

The hosted stack has no Aspire dashboard. The API sends its traces, metrics and
logs to `OTLPENDPOINT` (a collector, New Relic, Grafana Cloud, Honeycomb, ...).

### New Relic

**API (OTLP APM):**

```bash
OTLPENDPOINT=https://otlp.nr-data.net
OTLPHEADERS=api-key=<YOUR_INGEST_LICENSE_KEY>
```

EU / JP / FedRAMP hosts work the same (`otlp.eu01.nr-data.net`,
`otlp.jp.nr-data.net`, `gov-otlp.nr-data.net`). When the endpoint is New Relic,
the API fills in New Relic's recommended OTLP settings unless you override them:
`http/protobuf`, delta metric temporality, base-2 exponential histograms, gzip
compression, and a 4095-character attribute value limit. Custom clinic metrics
use the `sabai.*` meter (`SaBai`) — face search, pharmacy orders, auth, sync,
push, registrations, visits, consults, referrals, and live stream subscribers.

**Frontend (Browser RUM + distributed tracing):** create a Browser app in New
Relic, enable **Distributed tracing** in Application settings, then copy the
snippet values into the Compose `.env`:

```bash
NEWRELICBROWSERACCOUNTID=<accountID>
NEWRELICBROWSERTRUSTKEY=<trustKey>
NEWRELICBROWSERAGENTID=<agentID>
NEWRELICBROWSERLICENSEKEY=<licenseKey>
NEWRELICBROWSERAPPLICATIONID=<applicationID>
# Optional; US default is bam.nr-data.net
NEWRELICBROWSERBEACON=bam.nr-data.net
```

Same-origin `/api` fetches get W3C `traceparent` / `tracestate` headers from the
Browser agent; the Nuxt proxy forwards them to SaBai.API so New Relic can join
browser and API spans on one distributed trace. RUM analytics themselves are
posted to same-origin `/nr` and proxied by Nuxt to `bam*.nr-data.net`, so ad
blockers that deny New Relic's domain do not drop Browser data.

Nothing is provisioned on the hosted services. The API applies its EF Core
migrations on startup, so the database user must be able to create tables. The
bucket is created only if it does not exist, so keys limited to an existing
bucket are enough. Storage connection-string values cannot contain `;`.

## Coolify without downtime

For a single VM, the Swarm stack in [`deploy/`](../deploy/README.md) is the simpler
route and is what the deploy workflow uses. The notes below are for staying on
Coolify.

Coolify replaces a container without a gap (start the new one, wait until it is
healthy, then stop the old one) only for single-container applications. A
**Docker Compose** application is always stopped and started, and so is any
application that publishes a host port. The compose files above do both, so on
Coolify deploy the parts as separate resources instead:

| Resource | Type                 | Settings                                                                                         |
| -------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| Qdrant   | Service / database   | `qdrant/qdrant`, a persistent volume on `/qdrant/storage`, `QDRANT__SERVICE__API_KEY`              |
| API      | Application, Dockerfile | Base directory `/`, Dockerfile `/SaBai.API/Dockerfile`, Ports Exposes `8080`, its own domain  |
| Frontend | Application, Dockerfile | Base directory `/`, Dockerfile `/SaBai.Web.Nuxt/Dockerfile`, Ports Exposes `3000`, the public domain |

On both applications:

- **Port Mappings: empty.** Traefik reaches the container by its domain; a
  published host port turns rolling updates off.
- **Container naming: the default** (no custom or consistent name).
- **Healthcheck page: disabled.** The images carry their own `HEALTHCHECK`
  (`/healthcheck` on the API, `/healthz` on the frontend); an enabled dashboard
  check replaces it.
- Environment variables as in the compose file's `environment:` block. The API
  reaches Qdrant by the Qdrant resource's internal host name.

Set the frontend's `NUXT_API_URL` to the API's domain (`https://api.example.org`),
not to a container name. Traefik sends requests only to healthy containers; a
Docker network alias also resolves to a new API container that is still
migrating, and to an old one that is shutting down.

A deployment log that says `Rolling update started`, `New container is healthy`
and `Rolling update completed` means the overlap worked. If it names a reason
rolling updates are not supported, fix that setting.

### The last few failed requests

Traefik learns that the old container is gone a moment after it stops, and
requests sent to it in that moment fail with 502. Let Traefik retry them on the
other container: under **Container labels** on each application add

```
traefik.http.middlewares.sabai-retry.retry.attempts=3
traefik.http.middlewares.sabai-retry.retry.initialinterval=100ms
```

and append `sabai-retry` to the existing `traefik.http.routers.<name>.middlewares=`
line of the HTTPS router (for example `gzip,sabai-retry`).

### What a release must respect

Two versions run side by side for a few seconds on every deploy, and the new one
migrates the database while the old one is still serving:

- **Migrations must work with the previous release.** Add columns and tables
  freely (nullable or with a default). Dropping or renaming a column, or making
  one required, takes two releases: first stop using it, then remove it.
- Sessions, the upstream sync worker and cookie keys are already safe with two
  API instances. A face reindex in progress is cut off by a deploy and has to
  be started again.
- Browsers that loaded the old frontend keep it until they reload; the service
  worker already holds all of its files.

Test it once before relying on it: run
`while true; do curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/api/healthcheck; sleep 0.2; done`
during a deploy and check that every line is `200`.
