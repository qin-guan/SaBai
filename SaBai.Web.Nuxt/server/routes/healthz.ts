/**
 * Readiness probe for the container health check (see the Dockerfile). It
 * answers for this server only: the API being down must not take the app
 * shell, which also works offline, out of the proxy.
 */
export default defineEventHandler(() => "ok");
