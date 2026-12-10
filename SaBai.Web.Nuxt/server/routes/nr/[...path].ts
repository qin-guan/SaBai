/**
 * Same-origin proxy for New Relic Browser analytics.
 *
 * The Browser agent is configured with `init.proxy.beacon = "{host}/nr"` so RUM
 * posts hit this route instead of `*.nr-data.net` (often blocked by ad blockers).
 * We forward the path and body unchanged to the configured upstream beacon:
 *
 *   POST /nr/1/asdf?a=123  →  POST https://bam.nr-data.net/1/asdf?a=123
 *
 * Session cookies and client IP headers are stripped before the hop to New Relic.
 */
export default defineEventHandler((event) => {
  const beacon = resolveNewRelicBeaconHost(
    useRuntimeConfig(event).public.newRelic?.beacon as string | undefined,
  )
  if (!isAllowedNewRelicBeaconHost(beacon)) {
    throw createError({ statusCode: 502, statusMessage: 'New Relic beacon is not configured' })
  }

  const target = newRelicUpstreamUrl(beacon, event.path)
  return proxyRequest(event, target, {
    streamRequest: true,
    headers: newRelicProxyHeaders(event),
  })
})
