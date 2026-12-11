/// <reference lib="webworker" />
import { ExpirationPlugin } from 'workbox-expiration'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { notificationTargetUrl, parsePushPayload } from '../utils/pushPayload'

/**
 * Service worker of the installed PWA:
 * 1. Precaches the app shell (JS, CSS, HTML, icons, fonts) via Workbox.
 * 2. Serves the cached shell for app routes when offline (never for `/api`).
 * 3. Caches patient photos (`StaleWhileRevalidate`) and static fonts (`CacheFirst`).
 * 4. Handles Web Push notifications and notification clicks.
 *
 * API data is not cached here: the app keeps it in IndexedDB (app/offline).
 */
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST ?? [])

// SPA navigation fallback to the precached shell (`/`, see nuxt.config.ts),
// never intercepting the API or the New Relic beacon proxy.
try {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/'), {
      denylist: [/^\/api\//, /^\/nr(?:\/|$)/],
    }),
  )
} catch {
  // Without a precached shell (dev server before the first build), navigation falls through to network.
}

// Cache fonts & static icons/images.
registerRoute(
  ({ request }) => request.destination === 'font' || request.destination === 'style',
  new CacheFirst({
    cacheName: 'sabai-static-assets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      }),
    ],
  }),
)

const isPatientPhoto = (url: URL) => /^\/api\/patients\/[^/]+\/photo$/.test(url.pathname)
const isThumbnail = (url: URL) => url.searchParams.get('size') === 'thumb'

// Cache photo thumbnails (lists and banners) for offline viewing. They are a
// few kilobytes each and a list shows many, so they get their own, larger
// cache and do not push full photos out of theirs. The API answers 304 for a
// photo the browser's HTTP cache already holds, so revalidating is cheap.
registerRoute(
  ({ url, request }) => request.method === 'GET' && isPatientPhoto(url) && isThumbnail(url),
  new StaleWhileRevalidate({
    cacheName: 'sabai-patient-thumbnails',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 3000,
        maxAgeSeconds: 7 * 24 * 60 * 60,
      }),
    ],
  }),
)

// Cache patient photos & uploaded file previews for offline viewing.
registerRoute(
  ({ url, request }) =>
    request.method === 'GET'
    && ((isPatientPhoto(url) && !isThumbnail(url))
      || /^\/api\/files\/[^/]+\/content$/.test(url.pathname)),
  new StaleWhileRevalidate({
    cacheName: 'sabai-patient-media',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 250,
        maxAgeSeconds: 7 * 24 * 60 * 60,
      }),
    ],
  }),
)

// PDF.js data files (image decoders, fonts, character maps), kept once a PDF has
// needed them so the same kind of PDF also opens offline.
registerRoute(
  ({ url, request }) => request.method === 'GET' && url.pathname.startsWith('/pdfjs/'),
  new StaleWhileRevalidate({
    cacheName: 'sabai-pdfjs-assets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      }),
    ],
  }),
)

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting()
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event.data?.text())
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      requireInteraction: payload.requireInteraction,
      icon: '/pwa-192x192.png',
      badge: '/notification-badge.png',
      data: { url: payload.url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = notificationTargetUrl(event.notification.data?.url, self.location.origin)

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // Reuse an open app window rather than stacking a second one.
    const open = windows.find(client => client.url === target) ?? windows[0]
    if (open) {
      await open.focus()
      if (open.url !== target)
        await open.navigate(target)
      return
    }
    await self.clients.openWindow(target)
  })())
})
