import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addTemplate, createResolver, defineNuxtModule } from 'nuxt/kit'

/**
 * `#classic/sdk-hooks`: the query and mutation option helpers SaBai.Web imports
 * from `@sabai/sdk/hooks`, for the old design (app/classic).
 *
 * The SDK builds those helpers against @tanstack/react-query. They are plain
 * factories (query key + request function), so this writes the same source
 * into the build with the imports pointed at @tanstack/vue-query and the SDK's
 * public entry points. Names, query keys and requests are the SDK's own.
 */
export default defineNuxtModule({
  meta: { name: 'classic-sdk-hooks' },
  setup(_options, nuxt) {
    const { resolve } = createResolver(import.meta.url)
    const hooksDir = resolve('../../SaBai.Sdk/src/gen/hooks')

    const template = addTemplate({
      filename: 'classic-sdk-hooks.ts',
      write: true,
      getContents: () => {
        const files = readdirSync(hooksDir).filter(file => file.startsWith('use') && file.endsWith('.ts')).sort()
        let firstClient = ''
        const bodies = files.map((file) => {
          const source = readFileSync(join(hooksDir, file), 'utf8')
          firstClient ||= source.match(/import \{ (\w+) \} from '\.\.\/clients\//)?.[1] ?? ''
          return source
            .replace(/^\/\*\*[\s\S]*?\*\/\s*/, '')
            .replace(/^import type \{[^}]*\} from '\.\.\/\.kubb\/client'\n/m, '')
            .replace(/^import \{[^}]*\} from '@tanstack\/react-query'\n/m, '')
            .replace(/from '\.\.\/types\/[^']+'/g, 'from \'@sabai/sdk/types\'')
            .replace(/from '\.\.\/clients\/[^']+'/g, 'from \'@sabai/sdk/clients\'')
            .trim()
        })
        return [
          '// Written by modules/classic-sdk-hooks.ts from SaBai.Sdk/src/gen/hooks. Do not edit.',
          '/* eslint-disable */',
          'import { mutationOptions, queryOptions } from \'@tanstack/vue-query\'',
          `import type { ${firstClient} as AnyClient } from '@sabai/sdk/clients'`,
          '',
          'type RequestConfig = NonNullable<Parameters<typeof AnyClient>[0]>',
          'type ResponseErrorConfig<TError = unknown> = Error & { status?: number, data?: TError }',
          '',
          ...bodies,
          '',
        ].join('\n')
      },
    })

    nuxt.options.alias['#classic/sdk-hooks'] = template.dst
  },
})
