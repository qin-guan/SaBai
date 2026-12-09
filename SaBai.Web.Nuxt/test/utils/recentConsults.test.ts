import {
  MAX_RECENT_CONSULTS,
  describeRecentConsult,
  parseRecentConsults,
  touchRecentConsult,
} from '~/utils/recentConsults'

describe('touchRecentConsult', () => {
  it('puts an opened consult first', () => {
    const list = touchRecentConsult([{ patientId: 'p1', visitId: 'v1', openedAt: 1 }], 'p2', 'v2', 'opened', 5)
    expect(list).toEqual([
      { patientId: 'p2', visitId: 'v2', openedAt: 5 },
      { patientId: 'p1', visitId: 'v1', openedAt: 1 },
    ])
  })

  it('moves a consult opened again to the front without repeating it', () => {
    const start = [
      { patientId: 'p2', visitId: 'v2', openedAt: 5 },
      { patientId: 'p1', visitId: 'v1', openedAt: 1 },
    ]
    expect(touchRecentConsult(start, 'p1', 'v1', 'opened', 9)).toEqual([
      { patientId: 'p1', visitId: 'v1', openedAt: 9 },
      { patientId: 'p2', visitId: 'v2', openedAt: 5 },
    ])
  })

  it('marks a saved consult as edited and keeps that when it is opened again', () => {
    const opened = touchRecentConsult([], 'p1', 'v1', 'opened', 1)
    const edited = touchRecentConsult(opened, 'p1', 'v1', 'edited', 4)
    expect(edited).toEqual([{ patientId: 'p1', visitId: 'v1', openedAt: 1, editedAt: 4 }])
    expect(touchRecentConsult(edited, 'p1', 'v1', 'opened', 8)).toEqual([
      { patientId: 'p1', visitId: 'v1', openedAt: 8, editedAt: 4 },
    ])
  })

  it('keeps two visits of one patient apart', () => {
    const list = touchRecentConsult(touchRecentConsult([], 'p1', 'v1', 'opened', 1), 'p1', 'v2', 'opened', 2)
    expect(list.map(e => e.visitId)).toEqual(['v2', 'v1'])
  })

  it('drops the oldest beyond the limit', () => {
    let list = touchRecentConsult([], 'p', 'v0', 'opened', 0)
    for (let i = 1; i <= MAX_RECENT_CONSULTS; i++)
      list = touchRecentConsult(list, 'p', `v${i}`, 'opened', i)
    expect(list).toHaveLength(MAX_RECENT_CONSULTS)
    expect(list.some(e => e.visitId === 'v0')).toBe(false)
  })
})

describe('parseRecentConsults', () => {
  it('reads what was stored', () => {
    const list = [{ patientId: 'p1', visitId: 'v1', openedAt: 1, editedAt: 2 }]
    expect(parseRecentConsults(JSON.stringify(list))).toEqual(list)
  })

  it('ignores missing, broken and malformed data', () => {
    expect(parseRecentConsults(null)).toEqual([])
    expect(parseRecentConsults('{')).toEqual([])
    expect(parseRecentConsults('{"a":1}')).toEqual([])
    expect(parseRecentConsults(JSON.stringify([null, 'x', { patientId: 'p1' }, { patientId: 'p1', visitId: 'v1', openedAt: 'now' }]))).toEqual([])
  })
})

describe('describeRecentConsult', () => {
  const now = new Date(2026, 11, 9, 15, 0)

  it('gives only the time for today', () => {
    const openedAt = new Date(2026, 11, 9, 9, 5).getTime()
    expect(describeRecentConsult({ patientId: 'p', visitId: 'v', openedAt }, now)).toBe('Opened 09:05')
  })

  it('says edited, with the time of the edit', () => {
    const openedAt = new Date(2026, 11, 9, 14, 0).getTime()
    const editedAt = new Date(2026, 11, 9, 13, 30).getTime()
    expect(describeRecentConsult({ patientId: 'p', visitId: 'v', openedAt, editedAt }, now)).toBe('Edited 13:30')
  })

  it('adds the date for another day', () => {
    const openedAt = new Date(2026, 11, 8, 17, 45).getTime()
    expect(describeRecentConsult({ patientId: 'p', visitId: 'v', openedAt }, now)).toBe('Opened 8 Dec, 17:45')
  })
})
