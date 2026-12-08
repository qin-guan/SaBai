# The old design (`/classic`)

A one-for-one copy of `SaBai.Web` (the Next.js app, itself the port of upstream
`project-sabai`), written in Vue. Users reach it with **Switch back to old
design** in the sidebar and leave it with **Try the new design**. The choice is
remembered on the device (`composables/useDesignPreference.ts`,
`middleware/design.global.ts`).

It must look and behave exactly like `SaBai.Web`: same markup, same Tailwind
classes, same texts, same requests, same quirks. When `SaBai.Web` changes, make
the same change in the matching file here.

## Where things are

Every file mirrors a file of `SaBai.Web/src` at the same relative path:

| `SaBai.Web/src` | Here |
| --- | --- |
| `components/**/X.tsx` | `app/classic/components/**/X.vue` |
| `lib/**`, `hooks/**`, `types/**`, `utils/**` | `app/classic/lib/**`, `hooks/**`, `types/**`, `utils/**` (framework-free files are copied as they are) |
| `pages/a/index.tsx`, `pages/a/[id]/index.tsx` | `app/pages/classic/a/index.vue` or `a.vue`, `a/[id].vue`: the same file names as the new design's pages, so a classic route is named `classic-` + the new design's route name |
| `components/layouts/withDefaultLayout.tsx`, `pages/_app.tsx` | `app/layouts/classic.vue` (and `classic-blank.vue` for the sign-in page) |
| `styles/globals.css` | `app/assets/css/classic.css` (applies under `html.classic`) |
| `react-icons` | `app/classic/icons.ts` (the same SVG markup, as Vue components) |
| `react-hot-toast` | `app/classic/lib/toast` |
| `react-hook-form` + `@hookform/resolvers/zod` | `app/classic/lib/form` |
| `@sabai/sdk/hooks` | `#classic/sdk-hooks` (written at build time by `modules/classic-sdk-hooks.ts`) |
| `__tests__/lib/**` | `test/classic/lib/**` |

## Rules

- **Nothing here is auto-imported, and nothing of the new design is used.**
  `app/classic` is outside Nuxt's `components/`, `composables/` and `utils/`
  scanning, so import every classic component, hook and helper explicitly from
  `~/classic/...`. The new design's auto-imports are still in scope and several
  share a name with a classic helper (`paths`, `apiConfig`, `useVillageCode`,
  `usePatientPhoto`, `queryKeys`, …): a missing import compiles and silently uses
  the wrong one. Vue, vue-router and Nuxt auto-imports (`ref`, `computed`,
  `useRoute`, `navigateTo`, `<NuxtLink>`, `definePageMeta`) are fine.
- **Routes** are the Next.js routes under `/classic`. Build links with
  `paths` from `~/classic/utils/paths`, never by hand.
- **Data** goes through the old design's own query client (in memory, two
  retries, no offline queue), which the classic layouts provide: inside them
  `useQuery`, `useMutation` and `useQueryClient` from `@tanstack/vue-query` use
  it without further setup. Requests use `apiConfig` from
  `~/classic/lib/api/config` (no offline transport).
- **Styles**: one Tailwind build serves both designs. Under `html.classic` the
  theme variables hold `globals.css`'s values and Tailwind's default text sizes
  and radii, so class names copied from `SaBai.Web` render the same. The
  unlayered `input`, `textarea` and `label` rules of `globals.css` are kept (they
  beat utility classes, as they do there).
