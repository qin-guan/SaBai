import type { Component } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach } from 'vitest'
import { defineAsyncComponent } from 'vue'

/**
 * Mounting app components outside Nuxt, for regression tests of behaviour that
 * only shows in a mounted page. Nuxt's auto-imports come from unimport (see
 * vitest.config.ts); its auto-registered components are registered here the
 * way Nuxt names them (`pathPrefix: false`: by file name), loaded on first use.
 */

const mounted: VueWrapper[] = []

// Each test starts from an empty page, also when the previous one failed midway:
// unmount what it mounted first (Vue needs its DOM to do that), then clear the rest.
afterEach(() => {
  for (const wrapper of mounted.splice(0))
    wrapper.unmount()
  document.body.innerHTML = ''
  localStorage.clear()
})

const componentFiles = import.meta.glob<{ default: Component }>(['~/components/**/*.vue', '!~/components/ui/**'])

/** Every app component, by the name templates use (`<SnellenGuide>`, `<AppPanel>`…). */
export const appComponents: Record<string, Component> = Object.fromEntries(
  Object.entries(componentFiles).map(([path, load]) => [
    path.split('/').pop()!.replace(/\.vue$/, ''),
    defineAsyncComponent(load),
  ]),
)

/** A query client set up as the app's (plugins/api.ts) where it matters for refetching. */
export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { refetchOnWindowFocus: false, networkMode: 'offlineFirst', retry: false },
      mutations: { networkMode: 'always', retry: false },
    },
  })
}

/** The live stream's "someone saved something in this area" reload (`useLiveStream`), exactly as it calls it. */
export function liveRefresh(queryClient: QueryClient, root: readonly string[]) {
  return queryClient.invalidateQueries({ queryKey: [...root], refetchType: 'active' })
}

/** The stream's catch-up after a reconnect or a return to the app: everything on screen is reloaded. */
export function liveCatchUp(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ refetchType: 'active' })
}

/** An SDK request that fails the way the API answers a lookup for a record that was never saved. */
export function notFound() {
  const error = Object.assign(new Error('Not Found'), { status: 404 })
  return { unwrap: () => Promise.reject(error) }
}

/** Lets queries, async components and Vue settle (several rounds: async components resolve in steps). */
export async function settle() {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

export function mountWithApp<T extends Component>(component: T, props: Record<string, unknown>, queryClient = createTestQueryClient()) {
  // jsdom implements neither; components scroll new steps into view.
  Element.prototype.scrollTo ??= () => {}
  Element.prototype.scrollIntoView ??= () => {}
  const wrapper = mount(component, {
    props,
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      components: appComponents,
    },
  })
  mounted.push(wrapper)
  return { wrapper, queryClient }
}

/** Waits (up to `timeoutMs`) until `find` returns something: async components and queries resolve in steps. */
export async function waitFor<T>(find: () => T | null | undefined | false, what: string, timeoutMs = 2000): Promise<T> {
  const until = Date.now() + timeoutMs
  for (;;) {
    const found = find()
    if (found)
      return found
    if (Date.now() > until)
      throw new Error(`Timed out waiting for ${what}. Dialog: ${dialogText()?.slice(0, 200) ?? '(none)'}`)
    await settle()
  }
}

/** Clicks the first enabled button whose text matches, anywhere in the document (dialogs are teleported). */
export async function clickButton(text: RegExp) {
  const button = await waitFor(
    () => [...document.querySelectorAll('button')].find(b => text.test(b.textContent ?? '') && !b.disabled),
    `an enabled button matching ${text}`,
  )
  button.click()
  await settle()
}

export function dialogText() {
  return document.querySelector('[role=dialog]')?.textContent ?? null
}
