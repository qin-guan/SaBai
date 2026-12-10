import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  resolve(__dirname, '../../../app/assets/css/classic.css'),
  'utf8',
)

describe('classic.css', () => {
  it('resets the body font size the new design raises on phones', () => {
    const rule = /html\.classic body \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toMatch(/font-size:\s*1rem/)
    expect(rule).toMatch(/line-height:\s*1\.5/)
  })
})
