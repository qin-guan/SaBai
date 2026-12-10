/**
 * Guard: record lookups and the loading states built on them.
 *
 * Post-mortem (vision guided test, Dec 2026): a lookup for a visit's record
 * failed with 404 when none was saved yet, so its query had no data, and a
 * query without data goes back to loading on every refetch. Forms were shown
 * only while their lookup was "not loading", so each live refresh unmounted
 * them: the guided test restarted, and the classic forms reset what was typed.
 *
 * Two rules keep that from coming back anywhere in app/:
 *  1. A record lookup turns "no record yet" into `null` data: the Nuxt fetchers
 *     through `orNoRecord`, every use of the SDK's lookup options through
 *     `withNoRecordAsNull` (observers of one query key must agree).
 *  2. A template never shows or hides content on a record lookup's raw
 *     `isLoading` / `isPending` / `isFetching`: it uses `useFirstLoad(isLoading)`.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const APP = join(__dirname, '../../app')

/** The SDK's per-record lookups, whose API answers 404 when nothing was recorded yet. */
const SDK_LOOKUPS = [
  'saBaiAPIEndpointsVitalsGetByVisitGetEndpoint',
  'saBaiAPIEndpointsEyesightGetByVisitGetEndpoint',
  'saBaiAPIEndpointsDentalGetByVisitGetEndpoint',
  'saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpoint',
  'saBaiAPIEndpointsPubertyGetByVitalsGetEndpoint',
]
/** The app's own lookup hooks (composables/useVisitRecords.ts): their data can be null or missing. */
const LOOKUP_HOOKS = ['useVisitVitals', 'useVisitEyesight', 'useVisitDental', 'useVitalsChildVitals', 'useVitalsPuberty', 'useConsult']
const LOADING_FLAGS = ['isLoading', 'isPending', 'isFetching']

function sourceFiles(dir = APP): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory())
      return sourceFiles(path)
    return /\.(?:vue|ts)$/.test(entry.name) ? [path] : []
  })
}

/** The text of a call starting at `open` (the index of its opening parenthesis). */
function callText(source: string, open: number): string {
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '(')
      depth++
    else if (source[i] === ')' && --depth === 0)
      return source.slice(open, i + 1)
  }
  return source.slice(open)
}

/** Rule 1 (SDK options): uses of a lookup's query options not wrapped in withNoRecordAsNull. */
export function unwrappedSdkLookups(source: string): string[] {
  const found: string[] = []
  for (const name of SDK_LOOKUPS) {
    const call = new RegExp(`(withNoRecordAsNull\\(\\s*)?\\b${name}QueryOptions\\(`, 'g')
    for (const match of source.matchAll(call)) {
      if (!match[1])
        found.push(`${name}QueryOptions`)
    }
  }
  return found
}

/**
 * Rule 2: the expressions, in this component's script, that hold a record
 * lookup's raw loading flags: `isLoading` (or its alias) from a destructured
 * lookup, or `query.isLoading` from one kept whole.
 */
export function lookupLoadingNames(script: string): string[] {
  const names: string[] = []
  const lookupCall = new RegExp(`const\\s+(\\{[^}]*\\}|\\w+)\\s*=\\s*(${LOOKUP_HOOKS.join('|')}|useQuery)\\s*\\(`, 'g')
  for (const match of script.matchAll(lookupCall)) {
    const [, binding, hook] = match
    if (hook === 'useQuery') {
      // A useQuery is a record lookup when its options are one (rule 1 makes sure they are wrapped).
      const call = callText(script, match.index! + match[0].length - 1)
      if (!SDK_LOOKUPS.some(name => call.includes(name)))
        continue
    }
    if (binding!.startsWith('{')) {
      for (const flag of LOADING_FLAGS) {
        const destructured = binding!.match(new RegExp(`\\b${flag}\\b(?:\\s*:\\s*(\\w+))?`))
        if (destructured)
          names.push(destructured[1] ?? flag)
      }
    }
    else {
      names.push(...LOADING_FLAGS.map(flag => `${binding}.${flag}`))
    }
  }
  return names
}

/**
 * Rule 2: template conditions that read one of `names`: `v-if`, `v-else-if`,
 * `v-show`, and loading props handed to a component that does the hiding
 * (`<StationPage :is-loading>` swaps the whole station form out).
 */
export function conditionsReading(template: string, names: string[]): string[] {
  const conditions = [...template.matchAll(/(?:\bv-(?:if|else-if|show)|:(?:is-)?loading)="([^"]*)"/g)].map(m => m[1]!)
  return conditions.filter(condition =>
    names.some(name => new RegExp(`(?<![\\w.$])${name.replace('.', '\\.')}(?![\\w$])`).test(condition)))
}

function splitSfc(source: string) {
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n')
  const start = source.indexOf('<template')
  const end = source.lastIndexOf('</template>')
  return { script: scripts, template: start >= 0 ? source.slice(start, end) : '' }
}

describe('the guard itself', () => {
  it('finds an SDK lookup used without withNoRecordAsNull', () => {
    expect(unwrappedSdkLookups('...saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions({ path }, apiConfig)'))
      .toEqual(['saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions'])
    expect(unwrappedSdkLookups('...withNoRecordAsNull(saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(\n  { path },\n))'))
      .toEqual([])
    // An import is not a use.
    expect(unwrappedSdkLookups('import { saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions } from \'x\'')).toEqual([])
  })

  it('finds a template gated on a lookup\'s raw loading flag', () => {
    const vision = splitSfc(`<script setup lang="ts">
const { data, isLoading } = useVisitEyesight(() => props.visitId)
</script>
<template><StateMessage v-if="isLoading" /><form v-else /></template>`)
    expect(conditionsReading(vision.template, lookupLoadingNames(vision.script))).toEqual(['isLoading'])

    const aliased = lookupLoadingNames('const { data: d, isLoading: eyesightLoading } = useQuery({\n  ...withNoRecordAsNull(saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions({ path })),\n})')
    expect(conditionsReading('<x v-if="eyesightLoading || other" />', aliased)).toEqual(['eyesightLoading || other'])

    // Through a component's loading prop: StationPage hides the whole form on it.
    const consult = lookupLoadingNames('const { data: requestedConsult, isLoading: isConsultLoading } = useConsult(requestedConsultId)')
    expect(conditionsReading('<StationPage :is-loading="isLoading || isConsultLoading" />', consult)).toEqual(['isLoading || isConsultLoading'])

    const whole = lookupLoadingNames('const vitalsQuery = useVisitVitals(() => id)')
    expect(conditionsReading('<x v-if="vitalsQuery.isLoading.value" />', whole)).toEqual(['vitalsQuery.isLoading.value'])
  })

  it('lets a first-load flag and unrelated queries through', () => {
    const names = lookupLoadingNames(`const { data, isLoading } = useVisitEyesight(() => id)
const showLoading = useFirstLoad(isLoading)
const { isLoading: listLoading } = useQuery({ queryKey: ['patients'], queryFn })`)
    expect(names).toEqual(['isLoading'])
    expect(conditionsReading('<x v-if="showLoading" /><y v-if="listLoading" /><z v-if="notLoading" />', names)).toEqual([])
  })
})

describe('record lookups in app/', () => {
  const files = sourceFiles().map(path => ({ path: relative(APP, path), source: readFileSync(path, 'utf8') }))

  it('scans the app', () => {
    expect(files.length).toBeGreaterThan(100)
    expect(files.some(f => f.path === 'components/vision/EyesightForm.vue')).toBe(true)
  })

  it('wrap every use of the SDK\'s lookup options in withNoRecordAsNull', () => {
    const offenders = files.flatMap(({ path, source }) => unwrappedSdkLookups(source).map(name => `${path}: ${name}`))
    expect(offenders).toEqual([])
  })

  it('make the Nuxt fetchers answer "no record" with null (orNoRecord)', () => {
    const source = files.find(f => f.path === 'offline/mutations/visitRecords.ts')!.source
    for (const name of SDK_LOOKUPS) {
      const use = source.indexOf(`${name}(`)
      expect(use, `${name} is fetched in visitRecords.ts`).toBeGreaterThan(0)
      // The request is the argument of orNoRecord on the same line.
      const line = source.slice(source.lastIndexOf('\n', use), source.indexOf('\n', use))
      expect(line, name).toContain(`orNoRecord(${name}(`)
    }
  })

  it('never show or hide content on a lookup\'s raw loading flag (use useFirstLoad)', () => {
    const offenders = files
      .filter(({ path }) => path.endsWith('.vue'))
      .flatMap(({ path, source }) => {
        const { script, template } = splitSfc(source)
        return conditionsReading(template, lookupLoadingNames(script)).map(condition => `${path}: gated on "${condition}"`)
      })
    expect(offenders).toEqual([])
  })
})
