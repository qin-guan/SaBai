/**
 * Builds New Relic Browser Agent options from public runtime config.
 * Returns null when the browser app is not configured (RUM stays off).
 *
 * Values come from a Browser app's Application settings in New Relic
 * (Copy/Paste snippet → `NREUM.init` / `info` / `loader_config`).
 *
 * Analytics go through the same-origin `/nr` Nitro proxy (see
 * `server/routes/nr/[...path].ts`) so ad blockers that block `*.nr-data.net` still
 * let RUM through — same idea as the `/api` proxy for SaBai.API.
 */

/** Same-origin path the Browser agent posts to; Nitro forwards to `*.nr-data.net`. */
export const NEW_RELIC_BEACON_PROXY_PATH = '/nr'

/**
 * Nuxt parses `NUXT_PUBLIC_*` overrides with destr, so all-digit values such
 * as account and application ids arrive as numbers, not strings.
 */
type ConfigValue = string | number | null

export type NewRelicBrowserPublicConfig = {
  accountId?: ConfigValue
  trustKey?: ConfigValue
  agentId?: ConfigValue
  licenseKey?: ConfigValue
  applicationId?: ConfigValue
  /** Upstream beacon host, e.g. bam.nr-data.net (US), bam.eu01.nr-data.net (EU). */
  beacon?: string
}

export type NewRelicBrowserAgentOptions = {
  init: {
    distributed_tracing: {
      enabled: true
      cors_use_tracecontext_headers: true
    }
    privacy: { cookies_enabled: true }
    ajax: { deny_list: string[] }
    proxy: { beacon: string }
  }
  info: {
    beacon: string
    errorBeacon: string
    licenseKey: string
    applicationID: string
    sa: 1
  }
  loader_config: {
    accountID: string
    trustKey: string
    agentID: string
    licenseKey: string
    applicationID: string
  }
}

const DEFAULT_BEACON = 'bam.nr-data.net'

/**
 * Host(+port)/path for `init.proxy.beacon` — no scheme, no trailing slash
 * (New Relic's required format). Example: `clinic.example.com/nr`.
 */
export function newRelicBeaconProxyTarget(pageHost: string): string {
  const host = pageHost.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  return `${host}${NEW_RELIC_BEACON_PROXY_PATH}`
}

/** Strip scheme/path/port junk; returns a bare hostname or empty. */
export function normalizeNewRelicBeaconHost(beacon: string | undefined | null): string {
  if (!beacon) return ''
  return beacon
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .toLowerCase()
}

/**
 * Only New Relic's own beacon hosts may be used as the upstream of `/nr`
 * (prevents the proxy becoming an open relay).
 */
export function isAllowedNewRelicBeaconHost(host: string): boolean {
  const h = normalizeNewRelicBeaconHost(host)
  if (!h) return false
  // bam.nr-data.net, bam.eu01.nr-data.net, bam.jp.nr-data.net, gov-bam.nr-data.net, …
  return /^(?:[a-z0-9-]+\.)*nr-data\.net$/.test(h)
}

export function resolveNewRelicBeaconHost(configBeacon: string | undefined | null): string {
  const host = normalizeNewRelicBeaconHost(configBeacon) || DEFAULT_BEACON
  return isAllowedNewRelicBeaconHost(host) ? host : DEFAULT_BEACON
}

export function buildNewRelicBrowserOptions(
  config: NewRelicBrowserPublicConfig | undefined | null,
  options?: { pageHost: string },
): NewRelicBrowserAgentOptions | null {
  if (!config) return null

  const accountId = trim(config.accountId)
  const trustKey = trim(config.trustKey) || accountId
  const agentId = trim(config.agentId)
  const licenseKey = trim(config.licenseKey)
  const applicationId = trim(config.applicationId)
  const beacon = resolveNewRelicBeaconHost(config.beacon)
  const pageHost = options?.pageHost?.trim()
  if (!accountId || !agentId || !licenseKey || !applicationId || !pageHost) {
    return null
  }

  const proxyBeacon = newRelicBeaconProxyTarget(pageHost)

  return {
    // Distributed tracing injects W3C `traceparent` / `tracestate` (and `newrelic`)
    // on same-origin AJAX so the /api proxy → SaBai.API OTLP spans share the browser trace.
    init: {
      distributed_tracing: {
        enabled: true,
        cors_use_tracecontext_headers: true,
      },
      privacy: { cookies_enabled: true },
      // Do not treat RUM beacons (direct or proxied) as AJAX metrics.
      ajax: { deny_list: [beacon, NEW_RELIC_BEACON_PROXY_PATH, proxyBeacon] },
      // First-party proxy: browser → /nr → bam*.nr-data.net (avoids ad blockers).
      proxy: { beacon: proxyBeacon },
    },
    info: {
      beacon,
      errorBeacon: beacon,
      licenseKey,
      applicationID: applicationId,
      sa: 1,
    },
    loader_config: {
      accountID: accountId,
      trustKey,
      agentID: agentId,
      licenseKey,
      applicationID: applicationId,
    },
  }
}

function trim(value: ConfigValue | undefined): string {
  return value == null ? '' : String(value).trim()
}
