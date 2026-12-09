import { describeSyncWarning } from '~/offline/syncWarning'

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
      detail: 'It is not on the server. Review it now.',
    })
    const both = describeSyncWarning({ offline: true, pending: 2, failed: 2, stalled: false })
    expect(both?.kind).toBe('failed')
    expect(both?.detail).toBe('They are not on the server. Review them now. 2 more are waiting for a connection.')
  })

  it('warns when waiting changes are stuck while online', () => {
    expect(describeSyncWarning({ ...calm, pending: 1, stalled: true })).toMatchObject({ kind: 'stalled', tone: 'danger', title: '1 change not sent yet' })
    expect(describeSyncWarning({ ...calm, stalled: true })).toBeNull()
  })
})
