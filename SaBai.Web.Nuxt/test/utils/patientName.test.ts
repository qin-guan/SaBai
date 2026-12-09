import { describe, expect, it } from 'vitest'
import { formatPatientName, formatPatientNameWithId } from '~/utils/patient'
import { formatPatientNameWithId as classicNameWithId } from '~/classic/lib/utils/patient'

describe('patient display names', () => {
  it.each([
    ['SOK DARA', 'Sok Dara'], ['sok dara', 'Sok Dara'],
    ['McDonald', 'McDonald'], ['SOK Dara', 'SOK Dara'], ['de Silva', 'de Silva'],
    ["O’NEILL ANNE-MARIE", "O’Neill Anne-Marie"],
    ['  SOK  DARA ', '  Sok  Dara '], ['', ''],
    ['សុខ ដារ៉ា', 'សុខ ដារ៉ា'], ['សុខ DARA', 'សុខ Dara'], ['ÉLODIE', 'Élodie'],
  ])('formats %s for display', (stored, display) => {
    expect(formatPatientName(stored)).toBe(display)
  })

  it('keeps patient codes unchanged in both interfaces', () => {
    expect(formatPatientNameWithId('SOK DARA', 'PC0012')).toBe('Sok Dara (PC0012)')
    expect(classicNameWithId('PC0012', 'SOK DARA')).toBe('Sok Dara (PC0012)')
    expect(formatPatientNameWithId('SOK DARA')).toBe('Sok Dara')
    expect(classicNameWithId(null, 'SOK DARA')).toBe('Sok Dara')
  })
})

it('does not change the source record used by edit forms and saves', () => {
  const patient = Object.freeze({ name: 'SOK DARA', displayId: 'PC0012' })
  expect(formatPatientNameWithId(patient.name, patient.displayId)).toBe('Sok Dara (PC0012)')
  expect(patient.name).toBe('SOK DARA')
})
