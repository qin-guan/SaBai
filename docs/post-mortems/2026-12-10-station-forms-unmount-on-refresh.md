# Post-mortem: the vision guided test resets and loses its results

**Date:** 2026-12-10
**Status:** Fixed in both frontends (Nuxt and Next.js), with regression tests and a static guard
**Affected:** Vision (worst), Dental, Vitals, and the consult screen's visit summary and clinical flags, on visits that had no record yet for that station

## Summary

At the vision station, a volunteer would run the guided Snellen test. Partway through, the guide jumped back to "Step 1 of 4 · Set up", or the modal closed. The form ended up empty and nothing was saved.

The trigger was any background refetch of the visit's eyesight lookup. The live update stream (`useLiveStream`) does those all the time. The cause was a combination of two things that are each reasonable on their own:

1. **"No record yet" was cached as an error.** For a visit with no eyesight record, the API answers `GET /visits/{id}/eyesight` with **404**, so TanStack Query stored the query as `status: "error"` with **no data**.
2. **The form was gated on `isLoading`.** `EyesightForm` rendered `<StateMessage v-if="isLoading">` and put the form in the `v-else` branch, and the guided test lives inside that form.

TanStack Query puts a query that has no data back into `status: "pending"` every time it refetches. That makes `isLoading` (`isPending && isFetching`) **true again** for the length of the request. On each refetch the form was therefore swapped out for the loading message and swapped back: the form and the `SnellenGuide` inside it were unmounted and remounted from scratch. Every bit of in-progress state went with them.

A query that has data, including `null`, stays `success` during a refetch, so screens for visits that already had a record were never affected. That is why the bug looked intermittent and showed up mostly on new patients.

## Timeline

| When | What |
| --- | --- |
| Before 2026-12-09 | The trap existed (404 cached as an error, forms gated on `isLoading`), but refetches were rare: reconnects, sync after offline work, and some mutations. |
| 2026-12-09 | The live update stream (`useLiveStream`, added in #143) began invalidating the active queries whenever data changed. Its catch-up also refetches every active query on reconnect, on return after 10s away, and every 60s while the stream is down. Refetches went from rare to constant. |
| 2026-12-10 | Report: "vision taking guided test is broken after filling out the form… the modal just disappears without any info filled in." A screen recording showed the guide resetting to step 1 mid-test, once just as a chat broadcast arrived, and finally the modal closing with the form empty. |
| 2026-12-10 | First fix (a1db22b): inline first-load gating in the Nuxt Eyesight and Dental forms. |
| 2026-12-10 | Root-cause fix across both apps, an audit of every loading gate, regression tests and a static guard (this change). |

## Root cause in detail

### Why the form remounted

```
GET /visits/{id}/eyesight -> 404           query: status=error, data=undefined
live "change" event -> invalidateQueries   query: status=pending, fetchStatus=fetching -> isLoading = true
  template: v-if="isLoading" -> loading message; the <form v-else> and the SnellenGuide are destroyed
GET -> 404 again                            query: status=error -> isLoading = false
  template: a brand new <form> and SnellenGuide are created at step 1
```

The `guide` ref that opens the modal lived in the parent, so it survived. The modal reopened around a **fresh** SnellenGuide at step 1. Readings already taken for the first eye lived in the destroyed component and were lost. If a refresh landed after "Fill in the form", the values went into a form instance that was about to be thrown away, so the volunteer saw an empty form and nothing to save.

The screen recording matches this exactly: the reset lined up with unrelated live events, such as the chat broadcast.

### Why other stations were hit differently

| Screen | Effect of a refetch on a visit with no record yet |
| --- | --- |
| Vision (Nuxt) | Guided test restarts at step 1; acuity readings lost (the reported bug). |
| Dental (Nuxt) | Form remounts and loses unsaved answers. |
| Vitals (Nuxt) | Already guarded by an inline "loaded once" flag, so not affected. |
| Classic design: Vision, Vitals, Dental | Worse: they also called `reset()` with the server record whenever the loading flag flipped, wiping typed input. No live stream is needed: a reconnect or an offline-sync refetch is enough. |
| Consult visit summary and clinical flags (both designs) | The panel flashed a spinner on every refresh. |
| Consult page deep link (Nuxt) | A `useConsult` lookup that 404s fed `:is-loading`, so `StationPage` remounted the consult form. |
| Next.js app: Vision, Dental, Vitals page, consult summary | Same trap with `if (isLoading) return <LoadingSpinner/>`. Triggered by `refetchOnReconnect` (on by default) and mutation invalidations; there is no live stream there. |

### Why it wasn't caught

- The trap is a non-obvious TanStack behaviour. `isLoading` reads like "first load", but for a query without data it means "fetching right now".
- Component tests seeded the lookups with data, or with `initialData: null`, so the query never sat in the error state.
- Nobody exercised the guided test on a **new** visit while other activity was happening on the server.
- The live stream greatly raised the refetch rate without anyone reviewing which screens gate on `isLoading`.

## The fix

Two layers, applied in both frontends.

### 1. "No record yet" is data, not an error

The per-visit record lookups (vitals, eyesight, dental, child vitals, puberty) now map **404** (and the legacy 400) to `null`:

- **Nuxt:** `orNoRecord(request)` and `withNoRecordAsNull(sdkQueryOptions)` in `app/utils/apiErrors.ts`. The offline-first fetchers in `app/offline/mutations/visitRecords.ts` use `orNoRecord`, and the classic components spread `withNoRecordAsNull(...)` over the SDK options.
- **Next.js:** the same helpers in `src/lib/api/errors.ts`, used by EyesightForm, DentalForm, the vitals page, VisitSummaryPanel and ClinicalFlagsPanel.

A missing record is now a `success` query with `data: null`, and it stays `success` through any number of refetches. Every other error (401, 403, 5xx, network) is still an error.

### 2. Only the first load may replace a form

`useFirstLoad(isLoading, key?)` (Nuxt: `app/composables/useFirstLoad.ts`; Next.js: `src/hooks/useFirstLoad.ts`) is true only while the **first** load for `key` (usually the visit id) is in flight. Forms and panels gate their loading state on it instead of raw `isLoading`. Even a real error, such as a 503 that refetches later, can no longer unmount a form that is in use. The classic forms' reset watchers use the same flag, so a refetch no longer wipes typed input.

### Side effect worth knowing

The offline mutation layer builds its `If-Unmodified-Since` basis from cached queries, and it now counts `null` queries too. A dental save on a visit that had no record therefore sends `If-Unmodified-Since`. The server only rejects (412) when **another user** modified the row in the meantime, so this only bites if a colleague created the record while you were editing, and refusing to overwrite their work is the safer outcome.

## Audit: where else could this happen?

We reviewed every loading gate in both apps (74 in Nuxt) against two questions: can the query be in an error state with no data, and does the gate unmount something holding state?

- **Lists and entity lookups** (patients, visits, referrals, orders, stock…) keep their data when they refetch, so they never fall back to `pending`. Safe.
- **Referrals**, including dental referrals and `referrals/[id]`: editor state lives in the script rather than in a component that gets unmounted, or the page shows an error instead of a form. Safe.
- **The per-visit record lookups and the consult deep link** were the vulnerable set. All are fixed (table above).

## Regression tests

**Nuxt** (`SaBai.Web.Nuxt/test`, `pnpm test`):

- `components/stationFormsLiveRefresh.test.ts`: mounts the real Vision, Vitals and Dental forms (jsdom project) against 404 lookups and fires the same invalidations as a live refresh and a catch-up. It checks that the vision guided test survives a refresh mid-test and fills in the form, that the same `<form>` element survives for vitals and dental, and that typed vitals survive a catch-up. On the original code these fail with the real symptoms ("Step 1 of 4 · Set up", query `status: 'error'`, a replaced form element).
- `utils/noRecord.test.ts`: `orNoRecord` / `withNoRecordAsNull`, plus a test that pins the TanStack behaviour itself ("the trap": an errored query reports `isLoading` again on refetch).
- `composables/useFirstLoad.test.ts`: first load only, cached data, key change, and a real `QueryObserver` with a 503.
- `offline/visitRecordFetchers.test.ts`: the five offline fetchers return `null` on 404 and still throw on 5xx and network errors.
- `guards/recordLookupLoading.test.ts`: **a static guard** over `app/`. It fails if an SDK record lookup isn't wrapped in `withNoRecordAsNull`, if an offline fetcher isn't wrapped in `orNoRecord`, or if a template gates (`v-if`, `v-show`, `:is-loading`, `:loading`) on the raw `isLoading` of a record lookup. Run against the original code, it lists exactly the files from the audit.

**Next.js** (`SaBai.Web/src/__tests__/regressions`, `pnpm test:run`):

- `recordLookupRefetch.test.tsx`: the vision guided test survives refreshes mid-test, a missing record is cached as `null`, typed acuity survives, the dental form element survives, and the consult summary never flashes its spinner. The mocked 404 answers after a short delay like a real request; an instant rejection lets React batch the `pending` state away and hides the bug. All five fail on the original code.
- `vitalsPageRefetch.test.tsx`: typed vitals survive a refresh on a visit with no vitals yet. Fails on the original code.
- `noRecordAndFirstLoad.test.tsx`: unit tests for the helpers, `useFirstLoad`, and the TanStack trap.

## Lessons and follow-ups

- **Rule:** never gate a form on raw `isLoading`. Use `useFirstLoad`. In Nuxt, the static guard enforces this for record lookups.
- **Rule:** "not found" for a 1:1 child record is an empty state. Model it as `null` data, not as an error.
- When adding something that refetches broadly (like the live stream), review which screens gate on loading flags.
- Possible follow-up: have the API answer these lookups with `200 null` (or `204`) instead of 404, so no client has to special-case them.
- Possible follow-up: port the static guard to the Next.js app if it stays in active use.
