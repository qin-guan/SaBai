import { describe, expect, it } from 'vitest'
import { syncSelectValue } from '~/classic/components/referrals/controlledSelect'

type FakeOption = { value: string; selected: boolean; disabled: boolean }

/** A stand-in for a `<select>`: selecting an option deselects the others. */
function fakeSelect(
  options: { value: string; selected?: boolean; disabled?: boolean }[],
) {
  const list: FakeOption[] = []
  for (const option of options) {
    let selected = option.selected ?? false
    list.push({
      value: option.value,
      disabled: option.disabled ?? false,
      get selected() {
        return selected
      },
      set selected(next: boolean) {
        if (next) for (const other of list) other.selected = false
        selected = next
      },
    })
  }
  return { options: list } as unknown as HTMLSelectElement
}

const selectedValues = (select: HTMLSelectElement) =>
  [...select.options].filter((o) => o.selected).map((o) => o.value)

describe('syncSelectValue', () => {
  it('selects the option with the given value', () => {
    const select = fakeSelect([
      { value: 'New', selected: true },
      { value: 'Seen' },
      { value: 'Outgoing' },
    ])
    syncSelectValue(select, 'Seen')
    expect(selectedValues(select)).toEqual(['Seen'])
  })

  it('snaps back to the value after the user picked another option', () => {
    const select = fakeSelect([{ value: 'New' }, { value: 'Seen', selected: true }])
    syncSelectValue(select, 'New')
    expect(selectedValues(select)).toEqual(['New'])
  })

  it('selects the saved option even when it is disabled', () => {
    const select = fakeSelect([
      { value: 'none', selected: true },
      { value: 'closed-run', disabled: true },
    ])
    syncSelectValue(select, 'closed-run')
    expect(selectedValues(select)).toEqual(['closed-run'])
  })

  it('falls back to the first enabled option when none matches, as React does', () => {
    const select = fakeSelect([
      { value: 'a', disabled: true },
      { value: 'b' },
      { value: 'c', selected: true },
    ])
    syncSelectValue(select, 'missing')
    expect(selectedValues(select)).toEqual(['b'])
  })

  it('does nothing without an element or without options', () => {
    expect(() => syncSelectValue(null, 'x')).not.toThrow()
    const select = fakeSelect([])
    syncSelectValue(select, 'x')
    expect(selectedValues(select)).toEqual([])
  })
})
