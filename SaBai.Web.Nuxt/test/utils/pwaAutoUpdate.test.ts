/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest'
import { clearPageEdited, hasPendingWork, isFormEdit, markPageEdited, trackPendingWork } from '~/utils/pendingWork'
import { decideUpdate, UPDATE_PROMPT_AFTER_MS } from '~/utils/pwaAutoUpdate'

const quiet = { pending: false, idle: false, hidden: false, waitedMs: 0 }

describe('decideUpdate', () => {
  it('installs when the person is idle or the app is in the background, with nothing unsaved', () => {
    expect(decideUpdate({ ...quiet, idle: true })).toBe('apply')
    expect(decideUpdate({ ...quiet, hidden: true })).toBe('apply')
  })

  it('never installs over unsaved work, however idle: it offers the button instead', () => {
    expect(decideUpdate({ ...quiet, pending: true, idle: true, hidden: true })).toBe('prompt')
  })

  it('waits for a quiet moment while the person is active, then offers the button', () => {
    expect(decideUpdate(quiet)).toBe('wait')
    expect(decideUpdate({ ...quiet, waitedMs: UPDATE_PROMPT_AFTER_MS })).toBe('prompt')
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
