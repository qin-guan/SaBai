import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const fetching = ref(0)

vi.mock('@tanstack/vue-query', () => ({
  useIsFetching: () => fetching,
}))

const { default: QueryLoadingBar } = await import('~/components/app/QueryLoadingBar.vue')

function mountBar() {
  return mount(QueryLoadingBar, { attachTo: document.body })
}

async function waitForShow() {
  await vi.advanceTimersByTimeAsync(250)
  await nextTick()
}

describe('QueryLoadingBar', () => {
  beforeEach(() => {
    fetching.value = 0
    sessionStorage.clear()
    vi.useFakeTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    sessionStorage.clear()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('stays hidden for quick fetches and shows after the delay', async () => {
    mountBar()
    fetching.value = 1
    await nextTick()
    expect(document.querySelector('[data-loading]')).toBeNull()

    await waitForShow()
    expect(document.querySelector('[data-loading]')).not.toBeNull()

    fetching.value = 0
    await nextTick()
    expect(document.querySelector('[data-loading]')).toBeNull()
  })

  it('shows a flying nyan cat when the whimsy roll hits', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    mountBar()
    fetching.value = 1
    await waitForShow()

    const bar = document.querySelector('[data-query-loading-bar]')
    expect(bar?.getAttribute('data-nyan')).toBe('true')
    expect(bar?.querySelector('.query-loading-nyan-cat')).not.toBeNull()
    expect(bar?.querySelector('.query-loading-nyan-slide')).not.toBeNull()
    expect(bar?.querySelector('.query-loading-nyan-trail')).not.toBeNull()
  })

  it('keeps the sky-blue slide when the whimsy roll misses', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    mountBar()
    fetching.value = 1
    await waitForShow()

    const bar = document.querySelector('[data-query-loading-bar]')
    expect(bar?.getAttribute('data-nyan')).toBeNull()
    expect(bar?.querySelector('.query-loading-bar-fill')).not.toBeNull()
    expect(bar?.querySelector('.query-loading-nyan-cat')).toBeNull()
  })

  it('forces the nyan cat when the session flag is on', async () => {
    sessionStorage.setItem('sabai.easter.nyan', '1')
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    mountBar()
    fetching.value = 1
    await waitForShow()

    const bar = document.querySelector('[data-query-loading-bar]')
    expect(bar?.getAttribute('data-nyan')).toBe('true')
    expect(bar?.querySelector('.query-loading-nyan-cat')).not.toBeNull()
  })
})
