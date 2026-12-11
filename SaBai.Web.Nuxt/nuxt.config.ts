import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { resolveAppGitInfo } from './build/gitInfo'

// The SPA shell is rendered by the Nitro server, not emitted as a file, so the
// service worker precaches it from `/` under a revision that changes per build.
const appShellRevision = Date.now().toString(36)

// PDF.js (the in-app PDF preview) fetches its data files when a PDF needs them:
// image decoders for scans, the standard fonts, character maps and colour
// profiles. They are served from /pdfjs (see app/utils/pdfjs.ts).
const pdfjsDir = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
const pdfjsAssets = ['wasm', 'standard_fonts', 'cmaps', 'iccs'].map(name => ({
  dir: join(pdfjsDir, name),
  baseURL: `/pdfjs/${name}`,
  maxAge: 60 * 60 * 24 * 30,
}))

// Commit/tag label for the sidebar, resolved once at build time (see build/gitInfo.ts).
const gitInfo = resolveAppGitInfo()

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/a11y', '@nuxt/fonts', '@nuxt/hints', '@nuxt/icon/module', '@nuxt/image', '@nuxt/scripts', 'shadcn-nuxt', '@vite-pwa/nuxt'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  // The app is a pure client of SaBai.API: auth is an HttpOnly session cookie
  // set by the API through the /api proxy,
  // patient photos are fetched as authenticated blobs and the webcam is
  // browser-only, so it renders on the client like SaBai.Web does.
  ssr: false,
  css: ['~/assets/css/main.css'],
  // Dev only. A full axe-core audit of the page after every navigation blocks
  // the main thread for seconds on long lists (the patient list), so it runs
  // only when asked for: `NUXT_A11Y=1 pnpm dev`, then the DevTools a11y tab.
  a11y: {
    enabled: !!process.env.NUXT_A11Y,
  },
  // Dev only. The lazy-load hints wrap every component's setup, and hydration
  // hints do nothing without SSR; both slow down rendering long lists.
  hints: {
    features: {
      hydration: false,
      lazyLoad: false,
    },
  },
  experimental: {
    defaults: {
      // Prefetch a route's code on hover or focus, not whenever a link scrolls
      // into view: a list has hundreds of links to the same page, and the
      // service worker already precaches every chunk.
      nuxtLink: { prefetchOn: { visibility: false, interaction: true } },
    },
  },
  // App components are referenced by file name (<PatientBanner>, <AppPanel>…).
  // shadcn components in components/ui are imported explicitly.
  components: [{ path: '~/components', pathPrefix: false, ignore: ['ui/**'] }],
  runtimeConfig: {
    // Server-only URL of SaBai.API, which may sit on an internal network the
    // browser cannot reach. The browser calls this server under /api and
    // server/api/[...path].ts proxies to it. Override with NUXT_API_URL.
    apiUrl: 'http://localhost:5250',
    public: {
      appVersion: gitInfo.version,
      appGitSha: gitInfo.sha,
      appGitRef: gitInfo.ref,
      // New Relic Browser RUM. Empty keeps the agent off. Override with
      // NUXT_PUBLIC_NEW_RELIC_* (see .env.example and plugins/newrelic.client.ts).
      newRelic: {
        accountId: '',
        trustKey: '',
        agentId: '',
        licenseKey: '',
        applicationId: '',
        beacon: '',
      },
    },
  },
  app: {
    head: {
      title: "Sa'Bai",
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#1f3a5f' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: "Sa'Bai" },
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
      ],
    },
  },
  // Installable PWA: the service worker precaches the app shell so the app opens
  // offline. Data offline is the Vue Query cache persisted in IndexedDB plus the
  // outbox of queued writes (app/offline).
  pwa: {
    strategies: 'injectManifest',
    srcDir: 'service-worker',
    filename: 'sw.ts',
    registerType: 'prompt',
    injectManifest: {
      // mjs: the PDF.js worker. Its data files are cached when first used instead (sw.ts).
      globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff2}'],
      globIgnores: ['pdfjs/**'],
      additionalManifestEntries: [{ url: '/', revision: appShellRevision }],
    },
    manifest: {
      id: '/',
      name: "Sa'Bai",
      short_name: "Sa'Bai",
      description: "Sa'Bai clinic patient records",
      lang: 'en',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#1f3a5f',
      background_color: '#eef1f5',
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    // Run the worker under `pnpm dev` too, so notifications and offline shell can be tested locally.
    devOptions: { enabled: true, type: 'module' },
  },
  nitro: {
    // Ship .gz and .br copies of the app's files (JS and CSS shrink to about a
    // third), served to browsers that accept them. API responses are
    // compressed as they pass through the proxy (server/utils/proxyCompression.ts).
    compressPublicAssets: true,
    publicAssets: pdfjsAssets,
  },
  fonts: {
    defaults: {
      weights: [400, 500, 600, 700],
    },
    families: [
      {
        name: 'Noto Sans Khmer',
        subsets: ['khmer'],
        styles: ['normal'],
        fallbacks: [],
      },
    ],
  },
  vite: {
    plugins: [
      tailwindcss(),
    ],
  },
  shadcn: {
    /**
     * Prefix for all the imported component.
     * @default "Ui"
     */
    prefix: '',
    /**
     * Directory that the component lives in.
     * Will respect the Nuxt aliases.
     * @link https://nuxt.com/docs/api/nuxt-config#alias
     * @default "@/components/ui"
     */
    componentDir: '@/components/ui'
  }
})
