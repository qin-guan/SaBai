import { connectionPhase, describeSyncWarning } from '~/offline/syncWarning'

const calm = { offline: false, pending: 0, failed: 0, stalled: false }

describe('describeSyncWarning', () => {
  it('says nothing when online and everything is sent', () => {
    expect(describeSyncWarning(calm)).toBeNull()
    // Writes on their way out are not a warning until they stall.
    expect(describeSyncWarning({ ...calm, pending: 2 })).toBeNull()
  })

  it('is calm about reading saved data offline', () => {
    const warning = describeSyncWarning({ ...calm, offline: true })
    expect(warning).toMatchObject({ kind: 'offline', tone: 'caution' })
  })

  it('is loud when changes are waiting offline', () => {
    const warning = describeSyncWarning({ ...calm, offline: true, pending: 3 })
    expect(warning).toMatchObject({ kind: 'offline-unsent', tone: 'danger', title: 'No connection: 3 changes not sent' })
    expect(describeSyncWarning({ ...calm, offline: true, pending: 1 })?.title).toBe('No connection: 1 change not sent')
  })

  it('puts changes the server would not take first, online or offline', () => {
    expect(describeSyncWarning({ ...calm, failed: 1 })).toMatchObject({
      kind: 'failed',
      tone: 'danger',
      title: '1 change could not be synced',
      detail: 'Not on the server. Review it now.',
    })
    const both = describeSyncWarning({ offline: true, pending: 2, failed: 2, stalled: false })
    expect(both?.kind).toBe('failed')
    expect(both?.detail).toBe('Not on the server. Review them now. 2 more are waiting for a connection.')
  })

  it('warns when waiting changes are stuck while online', () => {
    expect(describeSyncWarning({ ...calm, pending: 1, stalled: true })).toMatchObject({ kind: 'stalled', tone: 'danger', title: '1 change not sent yet' })
    expect(describeSyncWarning({ ...calm, stalled: true })).toBeNull()
  })

  it('is calm while the server is updating: neutral tone, no "no connection"', () => {
    const warning = describeSyncWarning({ ...calm, offline: true, updating: true })
    expect(warning).toMatchObject({ kind: 'updating', tone: 'info', title: 'Server is updating' })
    expect(warning?.detail).toContain('30 seconds')
    expect(describeSyncWarning({ ...calm, offline: true, updating: true, pending: 2 })).toMatchObject({
      kind: 'updating',
      tone: 'info',
    })
    expect(describeSyncWarning({ ...calm, offline: true, updating: true, pending: 2 })?.detail).toContain('2 changes')
  })

  it('still puts refused changes first during an update, and is alarming again once the window is over', () => {
    expect(describeSyncWarning({ ...calm, offline: true, updating: true, failed: 1 })?.kind).toBe('failed')
    expect(describeSyncWarning({ ...calm, offline: true, updating: false, pending: 1 })?.kind).toBe('offline-unsent')
    expect(describeSyncWarning({ ...calm, offline: true, updating: false })?.kind).toBe('offline')
  })

  it('says nothing about an update while online, and does not call writes stalled during one', () => {
    expect(describeSyncWarning({ ...calm, updating: true })).toBeNull()
    expect(describeSyncWarning({ ...calm, updating: true, pending: 1, stalled: true })).toBeNull()
  })
})

describe('connectionPhase', () => {
  it('tells an announced update from a lost connection', () => {
    expect(connectionPhase(false, false)).toBe('online')
    expect(connectionPhase(false, true)).toBe('online')
    expect(connectionPhase(true, true)).toBe('updating')
    expect(connectionPhase(true, false)).toBe('offline')
  })
})
