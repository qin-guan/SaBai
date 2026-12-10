import {
  isAllowedNewRelicBeaconHost,
  NEW_RELIC_BEACON_PROXY_PATH,
  resolveNewRelicBeaconHost,
} from '../../app/utils/newRelicBrowser'

export { NEW_RELIC_BEACON_PROXY_PATH, isAllowedNewRelicBeaconHost, resolveNewRelicBeaconHost }

/** Headers that must not leave the clinic toward New Relic. */
const STRIP_HEADERS = [
  'cookie',
  'authorization',
  'proxy-authorization',
  // Client IP → New Relic geolocation; omit so NR sees the proxy (our server).
  'x-forwarded-for',
  'x-real-ip',
  'forwarded',
  'cf-connecting-ip',
  'true-client-ip',
] as const

/**
 * Builds the upstream New Relic beacon URL for a request under `/nr`.
 * `https://{beacon}{pathAndQuery}` where pathAndQuery is the request after `/nr`.
 */
export function newRelicUpstreamUrl(beaconHost: string, requestPathWithQuery: string): string {
  const host = resolveNewRelicBeaconHost(beaconHost)
  if (!isAllowedNewRelicBeaconHost(host)) {
    throw new Error(`Refusing to proxy to non-New Relic host: ${beaconHost}`)
  }

  const stripped = requestPathWithQuery.startsWith(NEW_RELIC_BEACON_PROXY_PATH)
    ? requestPathWithQuery.slice(NEW_RELIC_BEACON_PROXY_PATH.length)
    : requestPathWithQuery
  const path = stripped.startsWith('/') ? stripped : `/${stripped}`
  return `https://${host}${path === '/' ? '' : path}`
}

/** Proxy headers without session cookies or client IP. */
export function newRelicProxyHeaders(event: Parameters<typeof getProxyRequestHeaders>[0]) {
  const headers = { ...getProxyRequestHeaders(event) } as Record<string, string>
  for (const name of STRIP_HEADERS) {
    delete headers[name]
    delete headers[name.toUpperCase()]
  }
  return headers
}
