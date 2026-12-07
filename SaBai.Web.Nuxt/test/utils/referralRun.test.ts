import { describe, expect, it } from 'vitest'
import {
  formatRunDate,
  formatRunLabel,
  formatRunTime,
  groupRunsByDay,
  missingDefaultTimes,
  referralRunLabel,
  runsToPick,
  sortRuns,
  toApiTime,
  toTimeInputValue,
  todayIsoDate,
  upcomingRuns,
  type ReferralRunLike,
} from '~/utils/referralRun'

const run = (id: string, date: string, time: string, isAcceptingNewReferrals = true): ReferralRunLike => ({ id, date, time, isAcceptingNewReferrals })

describe('referral run formatting', () => {
  it('shows the saved day without going through the time zone', () => {
    expect(formatRunDate('2026-12-08')).toBe('Tue 8 Dec 2026')
    expect(formatRunDate('2026-01-01')).toBe('Thu 1 Jan 2026')
    expect(formatRunDate('not a date')).toBe('not a date')
  })

  it('shows times in 12-hour form', () => {
    expect(formatRunTime('09:00:00')).toBe('9:00 AM')
    expect(formatRunTime('09:00')).toBe('9:00 AM')
    expect(formatRunTime('13:30:00')).toBe('1:30 PM')
    expect(formatRunTime('00:15:00')).toBe('12:15 AM')
    expect(formatRunTime('12:00:00')).toBe('12:00 PM')
  })

  it('converts between a time input and the API', () => {
    expect(toTimeInputValue('13:00:00')).toBe('13:00')
    expect(toApiTime('13:00')).toBe('13:00:00')
    expect(toApiTime('13:00:00')).toBe('13:00:00')
  })

  it('labels a run, and a referral only when it is scheduled', () => {
    expect(formatRunLabel({ date: '2026-12-08', time: '13:00:00' })).toBe('Tue 8 Dec 2026, 1:00 PM')
    expect(referralRunLabel({ runDate: '2026-12-08', runTime: '09:00:00' })).toBe('Tue 8 Dec 2026, 9:00 AM')
    expect(referralRunLabel({ runDate: null, runTime: null })).toBeUndefined()
    expect(referralRunLabel({})).toBeUndefined()
  })

  it('writes today as a local yyyy-MM-dd', () => {
    expect(todayIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(todayIsoDate(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31')
  })
})

describe('referral run lists', () => {
  const runs = [
    run('c', '2026-12-09', '09:00:00'),
    run('b', '2026-12-08', '13:00:00', false),
    run('a', '2026-12-08', '09:00:00'),
    run('d', '2026-12-01', '09:00:00'),
  ]

  it('sorts by date, then time', () => {
    expect(sortRuns(runs).map(r => r.id)).toEqual(['d', 'a', 'b', 'c'])
    expect(runs.map(r => r.id)).toEqual(['c', 'b', 'a', 'd'])
  })

  it('offers runs accepting new referrals, plus the one the referral is on', () => {
    expect(runsToPick(runs).map(r => r.id)).toEqual(['d', 'a', 'c'])
    expect(runsToPick(runs, 'b').map(r => r.id)).toEqual(['d', 'a', 'b', 'c'])
    expect(runsToPick(undefined)).toEqual([])
  })

  it('keeps runs that have not left yet', () => {
    expect(upcomingRuns(runs, '2026-12-08').map(r => r.id)).toEqual(['c', 'b', 'a'])
    expect(upcomingRuns(undefined)).toEqual([])
  })

  it('groups by day in departure order', () => {
    expect(groupRunsByDay(runs).map(d => [d.date, d.runs.map(r => r.id)])).toEqual([
      ['2026-12-01', ['d']],
      ['2026-12-08', ['a', 'b']],
      ['2026-12-09', ['c']],
    ])
  })

  it('finds the default times a day still lacks', () => {
    expect(missingDefaultTimes(runs, '2026-12-08')).toEqual([])
    expect(missingDefaultTimes(runs, '2026-12-09')).toEqual(['13:00'])
    expect(missingDefaultTimes(runs, '2026-12-20')).toEqual(['09:00', '13:00'])
  })
})
