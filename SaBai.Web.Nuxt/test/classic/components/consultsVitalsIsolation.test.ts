import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The classic design must not use anything of the new design (see
// app/classic/README.md): a `~/utils/x` import compiles but pulls in the new
// design's copy of a helper. Guards the vitals and consults screens.
const root = join(__dirname, '../../../app')
const dirs = [
  'classic/components/vitals',
  'classic/components/consults',
  'pages/classic/vitals',
  'pages/classic/consults',
]

describe('classic vitals and consults screens', () => {
  for (const dir of dirs) {
    for (const file of readdirSync(join(root, dir)).filter((f) => f.endsWith('.vue'))) {
      it(`${dir}/${file} imports only classic modules`, () => {
        const source = readFileSync(join(root, dir, file), 'utf8')
        const foreign = [...source.matchAll(/from\s+'(~\/[^']+)'/g)]
          .map((m) => m[1])
          .filter((spec) => !spec.startsWith('~/classic/'))
        expect(foreign).toEqual([])
      })
    }
  }
})
