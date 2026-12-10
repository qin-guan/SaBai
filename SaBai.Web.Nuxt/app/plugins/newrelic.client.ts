import { BrowserAgent } from '@newrelic/browser-agent/loaders/browser-agent'
import { buildNewRelicBrowserOptions } from '~/utils/newRelicBrowser'

/**
 * New Relic Browser RUM. Runs first on the client so page loads, soft navigations,
 * JS errors and same-origin `/api` fetches are instrumented. When configured,
 * distributed tracing headers on those fetches let New Relic join browser spans
 * with SaBai.API OpenTelemetry spans end to end.
 */
export default defineNuxtPlugin({
  name: 'sabai:newrelic',
  enforce: 'pre',
  setup() {
    const options = buildNewRelicBrowserOptions(useRuntimeConfig().public.newRelic)
    if (!options) {
      return
    }

    // Instantiation starts the agent immediately (page-view timing from here).
    new BrowserAgent(options)
  },
})
