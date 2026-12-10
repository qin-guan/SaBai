import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('classic PatientPhoto default image', () => {
  it('ships the /default-profile.webp file the component falls back to', () => {
    const component = readFileSync(
      resolve(__dirname, '../../../app/classic/components/PatientPhoto.vue'),
      'utf8',
    )
    const src = /'(\/default-profile\.[a-z]+)'/.exec(component)?.[1]
    expect(src).toBe('/default-profile.webp')
    expect(existsSync(resolve(__dirname, '../../../public', `.${src}`))).toBe(true)
  })
})
