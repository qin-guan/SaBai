import { addDoneConsult, doneConsultTime, doneConsultsToday, parseDoneConsults } from '~/utils/doneConsults'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

describe('addDoneConsult', () => {
  it('puts the saved consult first', () => {
    const list = addDoneConsult([{ userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: at(9, 9) }], 'u', 'p2', 'v2', at(9, 10))
    expect(list.map(e => e.visitId)).toEqual(['v2', 'v1'])
  })

  it('counts a visit once however many consults it gets', () => {
    const first = addDoneConsult([], 'u', 'p1', 'v1', at(9, 9))
    expect(addDoneConsult(first, 'u', 'p1', 'v1', at(9, 11))).toEqual([
      { userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: at(9, 11) },
    ])
  })

  it('keeps two users\' consults of one visit apart', () => {
    const list = addDoneConsult(addDoneConsult([], 'u1', 'p1', 'v1', at(9, 9)), 'u2', 'p1', 'v1', at(9, 10))
    expect(list).toHaveLength(2)
  })

  it('drops earlier days', () => {
    const list = addDoneConsult([{ userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: at(8, 17) }], 'u', 'p2', 'v2', at(9, 9))
    expect(list.map(e => e.visitId)).toEqual(['v2'])
  })

  it('has no limit on a day\'s consults', () => {
    let list = addDoneConsult([], 'u', 'p', 'v0', at(9, 8))
    for (let i = 1; i < 80; i++)
      list = addDoneConsult(list, 'u', 'p', `v${i}`, at(9, 8, i % 60))
    expect(list).toHaveLength(80)
  })
})

describe('doneConsultsToday', () => {
  it('gives only this user\'s consults of today', () => {
    const list = [
      { userId: 'u', patientId: 'p3', visitId: 'v3', doneAt: at(9, 10) },
      { userId: 'other', patientId: 'p2', visitId: 'v2', doneAt: at(9, 9) },
      { userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: at(8, 17) },
    ]
    expect(doneConsultsToday(list, 'u', at(9, 15)).map(e => e.visitId)).toEqual(['v3'])
    expect(doneConsultsToday(list, 'u', at(10, 0, 1))).toEqual([])
  })
})

describe('parseDoneConsults', () => {
  it('reads what was stored', () => {
    const list = [{ userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: 1 }]
    expect(parseDoneConsults(JSON.stringify(list))).toEqual(list)
  })

  it('ignores missing, broken and malformed data', () => {
    expect(parseDoneConsults(null)).toEqual([])
    expect(parseDoneConsults('{')).toEqual([])
    expect(parseDoneConsults('{"a":1}')).toEqual([])
    expect(parseDoneConsults(JSON.stringify([null, 'x', { patientId: 'p1' }, { userId: 'u', patientId: 'p1', visitId: 'v1', doneAt: 'now' }]))).toEqual([])
  })
})

describe('doneConsultTime', () => {
  it('gives the time of day', () => {
    expect(doneConsultTime({ userId: 'u', patientId: 'p', visitId: 'v', doneAt: at(9, 9, 5) })).toBe('09:05')
  })
})
