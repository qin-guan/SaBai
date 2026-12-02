import { effectScope, nextTick, ref } from 'vue'
import { useIncrementalList } from '~/composables/useIncrementalList'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function setup<T>(...args: Parameters<typeof useIncrementalList<T>>) {
  const scope = effectScope()
  const list = scope.run(() => useIncrementalList(...args))!
  return { list, stop: () => scope.stop() }
}

describe('useIncrementalList', () => {
  it('shows the first page of a long list', () => {
    const { list } = setup(range(2000), { pageSize: 50 })
    expect(list.visible.value).toEqual(range(50))
    expect(list.shown.value).toBe(50)
    expect(list.total.value).toBe(2000)
    expect(list.hasMore.value).toBe(true)
    expect(list.remaining.value).toBe(1950)
  })

  it('shows a short list whole', () => {
    const { list } = setup(range(10), { pageSize: 50 })
    expect(list.visible.value).toEqual(range(10))
    expect(list.hasMore.value).toBe(false)
  })

  it('treats a missing list as empty', () => {
    const { list } = setup<number>(undefined)
    expect(list.visible.value).toEqual([])
    expect(list.hasMore.value).toBe(false)
  })

  it('adds a page at a time until the end', () => {
    const { list } = setup(range(120), { pageSize: 50 })
    list.showMore()
    expect(list.shown.value).toBe(100)
    list.showMore()
    expect(list.shown.value).toBe(120)
    expect(list.hasMore.value).toBe(false)
    list.showMore()
    expect(list.limit.value).toBe(150)
  })

  it('reveals a row past the shown pages, rounding up to a page', () => {
    const { list } = setup(range(500), { pageSize: 50 })
    list.reveal(30)
    expect(list.shown.value).toBe(50)
    list.reveal(120)
    expect(list.shown.value).toBe(150)
    expect(list.visible.value).toContain(120)
  })

  it('shows everything on request', () => {
    const { list } = setup(range(500), { pageSize: 50 })
    list.showAll()
    expect(list.shown.value).toBe(500)
    expect(list.hasMore.value).toBe(false)
  })

  it('keeps the shown rows when the data is refreshed', async () => {
    const source = ref(range(300))
    const { list } = setup(source, { pageSize: 50 })
    list.showMore()
    source.value = [...range(301)]
    await nextTick()
    expect(list.shown.value).toBe(100)
  })

  it('starts over when a filter changes', async () => {
    const search = ref('')
    const tags = ref<string[]>([])
    const { list } = setup(range(300), { pageSize: 50, resetOn: [search, tags] })
    list.showMore()
    search.value = 'a'
    await nextTick()
    expect(list.shown.value).toBe(50)

    list.showMore()
    tags.value.push('urgent')
    await nextTick()
    expect(list.shown.value).toBe(50)
  })
})
