import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import Unimport from 'unimport/unplugin'
import { defineConfig } from 'vitest/config'

const alias = {
  '~': fileURLToPath(new URL('./app', import.meta.url)),
  '@': fileURLToPath(new URL('./app', import.meta.url)),
  // Written by modules/classic-sdk-hooks.ts on `nuxt prepare` (postinstall).
  '#classic/sdk-hooks': fileURLToPath(new URL('./.nuxt/classic-sdk-hooks.ts', import.meta.url)),
}

export default defineConfig({
  test: {
    projects: [
      {
        // Unit tests for the framework-free logic in app/utils (ported from SaBai.Web) and composables.
        resolve: { alias },
        test: {
          name: 'unit',
          globals: true,
          environment: 'node',
          include: ['test/**/*.test.ts'],
          exclude: ['test/components/**'],
        },
      },
      {
        // Real components mounted in jsdom, for behaviour that only shows in a mounted page
        // (e.g. a form surviving a live refresh). Nuxt's auto-imports (app/utils,
        // app/composables, Vue and Vue Router's API) are provided by unimport, as Nuxt does
        // at build time; auto-registered components come from test/components/support.ts.
        resolve: { alias },
        plugins: [
          vue(),
          Unimport.vite({
            presets: ['vue', 'vue-router'],
            dirs: ['./app/utils', './app/composables'],
            addons: { vueTemplate: true },
          }),
        ],
        test: {
          name: 'components',
          globals: true,
          environment: 'jsdom',
          include: ['test/components/**/*.test.ts'],
        },
      },
    ],
  },
})
