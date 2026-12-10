/**
 * Reverse proxy to SaBai.API.
 *
 * The API sits on an internal network the browser cannot reach, so the app
 * calls this server on the same origin under `/api` and every request is
 * forwarded as-is (method, headers incl. the session cookie, streamed body) to
 * `runtimeConfig.apiUrl` with the `/api` prefix stripped:
 *
 *   GET /api/patients/1?x=y  →  GET {NUXT_API_URL}/patients/1?x=y
 *
 * New Relic Browser distributed tracing injects `traceparent`, `tracestate` and
 * `newrelic` on those same-origin fetches; they must reach SaBai.API so its
 * OpenTelemetry spans continue the browser trace end to end. `proxyRequest`
 * already forwards them (only hop-by-hop headers are stripped).
 *
 * JSON and other text responses are compressed on the way back to the browser
 * (see server/utils/proxyCompression.ts).
 */
const PREFIX = "/api";

export default defineEventHandler((event) => {
  const apiUrl = (useRuntimeConfig(event).apiUrl as string).replace(/\/+$/, "");
  // event.path keeps the original encoding and query string.
  const path = event.path.startsWith(PREFIX) ? event.path.slice(PREFIX.length) : event.path;

  return proxyRequest(event, apiUrl + (path.startsWith("/") ? path : `/${path}`), {
    // Stream request bodies (photo uploads) instead of buffering them in memory.
    streamRequest: true,
    // Called once the API's status and headers are set on our response.
    onResponse: async (event, response) => {
      const encoding = pickProxyEncoding(getRequestHeader(event, "accept-encoding"));
      if (!encoding || !response.body) return;
      const compress = shouldCompressProxyResponse({
        method: event.method,
        status: response.status,
        contentType: response.headers.get("content-type"),
        // Of the API's own body: `fetch` has already undone any encoding of it.
        contentLength: response.headers.has("content-encoding") ? null : response.headers.get("content-length"),
        cacheControl: response.headers.get("cache-control"),
      });
      // Ends the response, so the proxy does not send the body again.
      if (compress) await sendCompressed(event.node.res, response.body, encoding);
    },
  });
});
