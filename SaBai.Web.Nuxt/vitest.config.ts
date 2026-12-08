import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests for the framework-free logic in app/utils (ported from SaBai.Web).
export default defineConfig({
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./app', import.meta.url)),
      // Written by modules/classic-sdk-hooks.ts on `nuxt prepare` (postinstall).
      '#classic/sdk-hooks': fileURLToPath(new URL('./.nuxt/classic-sdk-hooks.ts', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
})
