import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import AnalyticsPage from '~/pages/analytics.vue'
import DailyBarChart from '~/components/analytics/DailyBarChart.vue'
import GenderBreakdown from '~/components/analytics/GenderBreakdown.vue'
import { lastDays, METRICS, longDayLabel, toIsoDate } from '~/utils/analytics'
import { mountWithApp, settle, waitFor } from './support'

const state = vi.hoisted(() => ({ days: null as any, override: null as any, queries: [] as any[] }))
vi.stubGlobal('useHead', vi.fn())
vi.mock('~/composables/useDailyAnalytics', async () => {
  const { computed, ref, toValue } = await import('vue')
  return { useDailyAnalytics: (range: any, enabled: any, age: any) => {
    state.queries.push({ range, enabled })
    return {
      data: computed(() => {
        const r = toValue(range) as { from: string, to: string }
        if (r.from === r.to && state.override.value) return state.override.value
        const day = { date: r.from, ...Object.fromEntries(METRICS.map(m => [m.key, 10])) }
        const single = r.from === r.to
        return { ...r, age: toValue(age), days: single ? [day] : (r.from === lastDays(7).from ? state.days.value : state.days.value.map((_: string, i: number) => { const date = new Date(`${r.from}T12:00:00`); date.setDate(date.getDate() + i); return toIsoDate(date) })).map((date: string) => ({ ...day, date })), totals: day,
          genders: { male: single ? state.days.value.indexOf(r.from) + 1 : 100, female: single ? 2 : 100 }, diagnosisCategories: [] }
      }),
      isLoading: ref(false), isFetching: ref(false), isError: ref(false), error: ref(null),
    }
  } }
})
vi.mock('~/composables/useMedicationAnalytics', async () => {
  const { ref } = await import('vue')
  return { useMedicationAnalytics: () => ({ data: ref(null), isError: ref(false), isFetching: ref(false) }) }
})

vi.mock('~/composables/useDentalTreatmentAnalytics', async () => {
  const { ref } = await import('vue')
  return { useDentalTreatmentAnalytics: () => ({ data: ref(null), isError: ref(false), isFetching: ref(false) }) }
})

beforeEach(() => {
  state.days = ref([lastDays(3).from, lastDays(2).from, lastDays(1).to])
  state.override = ref(null)
  state.queries = []
})

async function render() {
  const app = mountWithApp(AnalyticsPage, {})
  await waitFor(() => app.wrapper.findComponent(DailyBarChart).exists() && app.wrapper.findComponent(GenderBreakdown).exists(), 'day chart and gender counts')
  return app
}

describe('selected analytics day', () => {
  it('defaults to today and synchronizes day clicks, gender counts and comparison dates', async () => {
    const { wrapper } = await render()
    const chart = wrapper.getComponent(DailyBarChart)
    expect(chart.props('selectedDay')).toBe(lastDays(1).to)
    expect(wrapper.getComponent(GenderBreakdown).props('genders')).toEqual({ male: 3, female: 2 })
    const buttons = chart.findAll('[data-chart-plot] button')
    await buttons[0]!.trigger('click')
    await settle()
    const gender = wrapper.getComponent(GenderBreakdown)
    expect(gender.props('day')).toBe(state.days.value[0])
    expect(gender.props('genders')).toEqual({ male: 1, female: 2 })
    expect(gender.props('comparedDay')).toBe(lastDays(14).from)
    expect(buttons[0]!.attributes('aria-pressed')).toBe('true')
    expect(buttons[0]!.attributes('type')).toBe('button')
    expect(chart.text()).toContain(longDayLabel(state.days.value[0]))
    await chart.findAll('button').find(b => b.text() === 'Dental')!.trigger('click')
    expect(chart.props('selectedDay')).toBe(state.days.value[0])
  })

  it('does not change selection on hover and falls back to latest day outside today’s range', async () => {
    const { wrapper } = await render()
    const chart = wrapper.getComponent(DailyBarChart)
    await chart.find('[data-chart-plot] button').trigger('mouseenter')
    expect(chart.props('selectedDay')).toBe(lastDays(1).to)
    state.days.value = ['2020-01-01', '2020-01-02']
    await settle()
    expect(chart.props('selectedDay')).toBe('2020-01-02')
    expect(wrapper.getComponent(GenderBreakdown).props('day')).toBe('2020-01-02')
  })

  it('hides retained data from a different day or age group while loading new counts', async () => {
    const { wrapper } = await render()
    state.override.value = { from: '1999-01-01', to: '1999-01-01', age: 'All', genders: { male: 999, female: 999 } }
    await settle()
    expect(wrapper.findComponent(GenderBreakdown).exists()).toBe(false)
    expect(wrapper.text()).toContain('Loading gender counts for the selected day')
    state.override.value = { from: lastDays(1).to, to: lastDays(1).to, age: 'Under18', genders: { male: 999, female: 999 } }
    await settle()
    expect(wrapper.findComponent(GenderBreakdown).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('999')
  })
})
