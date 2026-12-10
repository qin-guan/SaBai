/**
 * Builds New Relic Browser Agent options from public runtime config.
 * Returns null when the browser app is not configured (RUM stays off).
 *
 * Values come from a Browser app's Application settings in New Relic
 * (Copy/Paste snippet → `NREUM.init` / `info` / `loader_config`).
 */
export type NewRelicBrowserPublicConfig = {
  accountId?: string
  trustKey?: string
  agentId?: string
  licenseKey?: string
  applicationId?: string
  /** Beacon host, e.g. bam.nr-data.net (US), bam.eu01.nr-data.net (EU). */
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

export function buildNewRelicBrowserOptions(
  config: NewRelicBrowserPublicConfig | undefined | null,
): NewRelicBrowserAgentOptions | null {
  if (!config) return null

  const accountId = trim(config.accountId)
  const trustKey = trim(config.trustKey) || accountId
  const agentId = trim(config.agentId)
  const licenseKey = trim(config.licenseKey)
  const applicationId = trim(config.applicationId)
  const beacon = trim(config.beacon) || DEFAULT_BEACON

  if (!accountId || !agentId || !licenseKey || !applicationId) {
    return null
  }

  return {
    // Distributed tracing injects W3C `traceparent` / `tracestate` (and `newrelic`)
    // on same-origin AJAX so the /api proxy → SaBai.API OTLP spans share the browser trace.
    init: {
      distributed_tracing: {
        enabled: true,
        cors_use_tracecontext_headers: true,
      },
      privacy: { cookies_enabled: true },
      ajax: { deny_list: [beacon] },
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

function trim(value: string | undefined): string {
  return value?.trim() ?? ''
}
