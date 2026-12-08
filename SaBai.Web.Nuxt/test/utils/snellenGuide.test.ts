import { describe, expect, it } from 'vitest'
import { pinholeSchema, visualAcuitySchema } from '~/utils/eyesight'
import {
  acuityRank,
  CHART_LINES,
  formatReading,
  GUIDE_START,
  guideAdvance,
  modifierLimits,
  needsPinhole,
  pinholeResult,
  type GuideEvent,
} from '~/utils/snellenGuide'

const run = (...events: GuideEvent[]) => events.reduce(guideAdvance, GUIDE_START)

describe('readings', () => {
  it('formats lines with letters missed or read on the next line', () => {
    expect(formatReading(9)).toBe('6/9')
    expect(formatReading(9, 2)).toBe('6/9+2')
    expect(formatReading(9, -2)).toBe('6/9-2')
    expect(formatReading(12, -1)).toBe('6/12-1')
  })

  it('orders readings from best to worst', () => {
    const ordered = ['6/6', '6/9+2', '6/9', '6/9-2', '6/12', '6/120', 'CF', 'HM', 'LP', 'NLP']
    const ranks = ordered.map(v => acuityRank(v)!)
    expect([...ranks].sort((a, b) => b - a)).toEqual(ranks)
    expect(acuityRank('NI')).toBeNull()
  })

  it('only offers readings the form accepts', () => {
    for (const { denominator } of CHART_LINES) {
      const { minus, plus } = modifierLimits(denominator)
      for (let m = -minus; m <= plus; m++) {
        expect(visualAcuitySchema.safeParse(formatReading(denominator, m)).success).toBe(true)
        expect(pinholeSchema.safeParse(formatReading(denominator, m)).success).toBe(true)
      }
    }
  })

  it('matches the clinic chart: ten lines, largest first, with fixed E directions', () => {
    expect(CHART_LINES.map(line => line.denominator)).toEqual([120, 60, 36, 24, 18, 15, 12, 9, 7.5, 6])
    expect(CHART_LINES.map(line => line.directions.length)).toEqual([1, 3, 4, 5, 5, 5, 5, 6, 7, 7])
    expect(CHART_LINES.find(line => line.denominator === 9)!.directions).toEqual(['up', 'left', 'right', 'up', 'right', 'down'])
  })

  it('limits missed letters to half the line: just passing is 6/9-3', () => {
    expect(modifierLimits(6).minus).toBe(3)
    expect(modifierLimits(7.5).minus).toBe(3)
    expect(modifierLimits(9).minus).toBe(3)
    expect(modifierLimits(18).minus).toBe(2)
    expect(modifierLimits(36).minus).toBe(2)
    expect(modifierLimits(60).minus).toBe(1)
    expect(modifierLimits(120).minus).toBe(0)
    expect(formatReading(9, -modifierLimits(9).minus)).toBe('6/9-3')
    expect(visualAcuitySchema.safeParse('6/9-3').success).toBe(true)
  })

  it('limits extras on the next line to half of it (a fail, so +i on this line)', () => {
    expect(modifierLimits(120).plus).toBe(1) // next line has 3 E's
    expect(modifierLimits(60).plus).toBe(2) // 4
    expect(modifierLimits(36).plus).toBe(2) // 5
    expect(modifierLimits(12).plus).toBe(3) // 6
    expect(modifierLimits(9).plus).toBe(3) // 7
    expect(modifierLimits(6)).toEqual({ minus: 3, plus: 0 }) // no line below
    expect(modifierLimits(999)).toEqual({ minus: 0, plus: 0 })
  })

  it('never offers a plus that reaches half of the next line', () => {
    CHART_LINES.slice(0, -1).forEach((line, i) => {
      expect(modifierLimits(line.denominator).plus).toBeLessThanOrEqual(CHART_LINES[i + 1]!.directions.length / 2)
    })
  })

  it('asks for a pinhole only when it can help', () => {
    expect(needsPinhole('6/6')).toBe(false)
    expect(needsPinhole('6/12')).toBe(false)
    expect(needsPinhole('6/12-1')).toBe(true)
    expect(needsPinhole('6/60')).toBe(true)
    expect(needsPinhole('CF')).toBe(false) // the low-vision ladder records CF directly
    expect(needsPinhole('HM')).toBe(false)
    expect(needsPinhole('NLP')).toBe(false)
  })

  it('records a pinhole reading that is no better as NI', () => {
    expect(pinholeResult('6/24', '6/12')).toBe('6/12')
    expect(pinholeResult('6/24', '6/24')).toBe('NI')
    expect(pinholeResult('6/24', '6/36')).toBe('NI')
    expect(pinholeResult('CF', '6/60')).toBe('6/60')
  })
})

describe('guide state machine', () => {
  it('goes right eye then left eye then review when both read well', () => {
    let state = run({ type: 'start' })
    expect(state.step).toEqual({ kind: 'acuity', eye: 'right' })
    state = guideAdvance(state, { type: 'read', value: '6/6' })
    expect(state.step).toEqual({ kind: 'acuity', eye: 'left' })
    state = guideAdvance(state, { type: 'read', value: '6/9-1' })
    expect(state.step).toEqual({ kind: 'review' })
    expect(state.results).toEqual({ rightEyeDegree: '6/6', leftEyeDegree: '6/9-1', rightEyePinhole: '', leftEyePinhole: '' })
  })

  it('records +i readings and judges the pinhole on them', () => {
    const state = run({ type: 'start' }, { type: 'read', value: '6/24+2' })
    expect(state.results.rightEyeDegree).toBe('6/24+2')
    expect(state.step).toEqual({ kind: 'pinhole', eye: 'right' })
    expect(guideAdvance(state, { type: 'read', value: '6/24+1' }).results.rightEyePinhole).toBe('NI')
    expect(guideAdvance(state, { type: 'read', value: '6/24+3' }).results.rightEyePinhole).toBe('6/24+3')
  })

  it('checks pinhole for an eye worse than 6/12', () => {
    let state = run({ type: 'start' }, { type: 'read', value: '6/24' })
    expect(state.step).toEqual({ kind: 'pinhole', eye: 'right' })
    state = guideAdvance(state, { type: 'read', value: '6/9' })
    expect(state.step).toEqual({ kind: 'acuity', eye: 'left' })
    expect(state.results.rightEyePinhole).toBe('6/9')
  })

  it('records NI from the button or from a reading that is no better', () => {
    const before = run({ type: 'start' }, { type: 'read', value: '6/24' })
    expect(guideAdvance(before, { type: 'noImprovement' }).results.rightEyePinhole).toBe('NI')
    expect(guideAdvance(before, { type: 'read', value: '6/36' }).results.rightEyePinhole).toBe('NI')
    expect(guideAdvance(before, { type: 'skip' }).results.rightEyePinhole).toBe('')
  })

  it('walks the low-vision ladder', () => {
    const blind = run({ type: 'start' }, { type: 'cannotRead' })
    expect(blind.step).toEqual({ kind: 'fingers', eye: 'right' })

    const cf = guideAdvance(blind, { type: 'answer', yes: true })
    expect(cf.results.rightEyeDegree).toBe('CF')
    expect(cf.step).toEqual({ kind: 'acuity', eye: 'left' })

    const hand = guideAdvance(blind, { type: 'answer', yes: false })
    expect(hand.step).toEqual({ kind: 'hand', eye: 'right' })
    const hm = guideAdvance(hand, { type: 'answer', yes: true })
    expect(hm.results.rightEyeDegree).toBe('HM')
    expect(hm.step).toEqual({ kind: 'acuity', eye: 'left' })

    const light = guideAdvance(hand, { type: 'answer', yes: false })
    expect(light.step).toEqual({ kind: 'light', eye: 'right' })
    expect(guideAdvance(light, { type: 'answer', yes: true }).results.rightEyeDegree).toBe('LP')
    expect(guideAdvance(light, { type: 'answer', yes: false }).results.rightEyeDegree).toBe('NLP')
  })

  it('leaves a skipped eye blank', () => {
    const state = run({ type: 'start' }, { type: 'skip' }, { type: 'read', value: '6/6' })
    expect(state.step).toEqual({ kind: 'review' })
    expect(state.results.rightEyeDegree).toBe('')
    expect(state.results.leftEyeDegree).toBe('6/6')
  })

  it('ignores events that do not belong to the step', () => {
    expect(guideAdvance(GUIDE_START, { type: 'read', value: '6/6' })).toBe(GUIDE_START)
    const acuity = run({ type: 'start' })
    expect(guideAdvance(acuity, { type: 'read', value: 'banana' })).toBe(acuity)
    expect(guideAdvance(acuity, { type: 'answer', yes: true })).toBe(acuity)
  })
})
