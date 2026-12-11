/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest'
import { clearPageEdited, hasPendingWork, isFormEdit, markPageEdited, trackPendingWork } from '~/utils/pendingWork'
import { decideUpdate, UPDATE_COUNTDOWN_MS, UPDATE_IDLE_MS } from '~/utils/pwaAutoUpdate'

describe('decideUpdate', () => {
  it('only offers the button while the person is active', () => {
    expect(decideUpdate({ pending: false, quietMs: 0 })).toEqual({ action: 'offer' })
    expect(decideUpdate({ pending: false, quietMs: UPDATE_IDLE_MS - 1 })).toEqual({ action: 'offer' })
  })

  it('counts down once idle, then installs', () => {
    expect(decideUpdate({ pending: false, quietMs: UPDATE_IDLE_MS })).toEqual({ action: 'countdown', secondsLeft: 30 })
    expect(decideUpdate({ pending: false, quietMs: UPDATE_IDLE_MS + 12_500 })).toEqual({ action: 'countdown', secondsLeft: 18 })
    expect(decideUpdate({ pending: false, quietMs: UPDATE_IDLE_MS + UPDATE_COUNTDOWN_MS - 1 })).toEqual({ action: 'countdown', secondsLeft: 1 })
    expect(decideUpdate({ pending: false, quietMs: UPDATE_IDLE_MS + UPDATE_COUNTDOWN_MS })).toEqual({ action: 'apply' })
  })

  it('never counts down or installs over unsaved work, however idle', () => {
    expect(decideUpdate({ pending: true, quietMs: 10 * UPDATE_IDLE_MS })).toEqual({ action: 'offer' })
  })
})

describe('hasPendingWork', () => {
  afterEach(() => {
    clearPageEdited()
    document.body.innerHTML = ''
  })

  it('follows the forms that report themselves, until they unregister', () => {
    let dirty = false
    const release = trackPendingWork(() => dirty)
    expect(hasPendingWork()).toBe(false)
    dirty = true
    expect(hasPendingWork()).toBe(true)
    release()
    expect(hasPendingWork()).toBe(false)
  })

  it('counts an edited field on the page until the person leaves it', () => {
    markPageEdited()
    expect(hasPendingWork()).toBe(true)
    clearPageEdited()
    expect(hasPendingWork()).toBe(false)
  })

  it('counts an open dialog, new design or classic', () => {
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>'
    expect(hasPendingWork()).toBe(true)
    document.body.innerHTML = '<dialog open></dialog>'
    expect(hasPendingWork()).toBe(true)
    document.body.innerHTML = '<dialog></dialog>'
    expect(hasPendingWork()).toBe(false)
  })
})

describe('isFormEdit', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('takes form fields, not search boxes', () => {
    document.body.innerHTML = `
      <input id="text"><textarea id="area"></textarea><select id="select"></select>
      <input id="search" type="search"><input id="combo" role="combobox">
      <form role="search"><input id="in-search"></form>
      <button id="button">x</button>
    `
    const el = (id: string) => document.getElementById(id)
    expect(['text', 'area', 'select'].every(id => isFormEdit(el(id)))).toBe(true)
    expect(['search', 'combo', 'in-search', 'button'].some(id => isFormEdit(el(id)))).toBe(false)
    expect(isFormEdit(null)).toBe(false)
  })
})
