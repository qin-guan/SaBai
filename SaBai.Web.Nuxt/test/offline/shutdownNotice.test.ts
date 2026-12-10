import { parseShutdownNotice } from '~/offline/shutdownNotice'

describe('parseShutdownNotice', () => {
  it('reads the expected downtime in ms', () => {
    expect(parseShutdownNotice('{"expectedDowntimeSeconds":30}')).toBe(30_000)
    expect(parseShutdownNotice('{"expectedDowntimeSeconds":12.5}')).toBe(12_500)
  })

  it('falls back to 30 s when missing or invalid', () => {
    for (const data of ['', 'nope', '{}', 'null', '[]', '{"expectedDowntimeSeconds":"20"}', '{"expectedDowntimeSeconds":null}', undefined])
      expect(parseShutdownNotice(data)).toBe(30_000)
  })

  it('clamps to 1 to 120 seconds', () => {
    expect(parseShutdownNotice('{"expectedDowntimeSeconds":0}')).toBe(1_000)
    expect(parseShutdownNotice('{"expectedDowntimeSeconds":-5}')).toBe(1_000)
    expect(parseShutdownNotice('{"expectedDowntimeSeconds":86400}')).toBe(120_000)
  })
})
