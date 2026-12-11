# SaBai.Web.Nuxt

Nuxt 4 port of `SaBai.Web` (Next.js). Same features and API calls, with a
utilitarian clinical UI modelled on EHR software (EPIC Hyperspace) and built on
shadcn-vue's **Lyra** style (`reka-lyra`: square corners, compact controls).
Text is set in **Atkinson Hyperlegible Next**, with **Atkinson Hyperlegible
Mono** for IDs and codes: both were drawn so look-alike characters (1/l/I, 0/O,
5/S) never get confused, which matters for patient IDs, doses and readings.

## Run

```bash
pnpm install                     # from the repo root (pnpm workspace)
pnpm --filter @sabai/sdk build   # the app imports the generated SDK
cp .env.example .env             # NUXT_API_URL → SaBai.API (server-side)
pnpm dev
```

`pnpm test` runs the unit tests in `test/`; `pnpm typecheck` runs vue-tsc.

The accessibility audit (`@nuxt/a11y`, axe-core) is off by default because it
re-scans the whole page after every navigation, which freezes long lists for
seconds. Run `NUXT_A11Y=1 pnpm dev` to turn it on and see the results in the
Nuxt DevTools a11y tab. Profile performance on `pnpm build && pnpm preview`:
the dev server adds Vue dev-mode checks and the DevTools modules.

## New Relic Browser RUM

Optional. Set `NUXT_PUBLIC_NEW_RELIC_*` (see `.env.example`) from a Browser app's
Copy/Paste snippet. The client plugin loads `@newrelic/browser-agent` with
distributed tracing on, so same-origin `/api` calls carry W3C trace headers that
SaBai.API continues via OpenTelemetry — end-to-end traces in New Relic when the
API also exports OTLP there. Leave the vars empty to keep RUM off.

Analytics are posted to same-origin `/nr` and Nitro proxies them to
`bam*.nr-data.net` (configured beacon). That keeps RUM working when ad blockers
would otherwise block New Relic's domain — the same pattern as `/api` for the
clinic API. Session cookies and client IP headers are stripped on that hop.

## Structure

| Path | What |
| --- | --- |
| `app/pages` | One page per SaBai.Web route (same URLs). |
| `app/layouts/default.vue` | App shell: navy app bar (Sa'Bai yellow while offline), activity sidebar, global keyboard shortcuts. |
| `app/components/ui` | shadcn-vue components (Lyra). Imported explicitly. |
| `app/components/app` | Building blocks: `AppPanel`, `PageHeader`, `FormField`, `ChoiceGroup`, `AppDialog`, `SaveBar`, `InfiniteListSentinel`… |
| `app/components/patient` | Patient banner, journey tracker, visit selector, station page frame, inline details form and edit dialog. |
| `app/composables` | Vue Query hooks over `@sabai/sdk`, `useOfflineMutation`, `useSyncState`, village selection, shortcuts. |
| `app/offline` | Offline core: outbox, replay, connectivity, server time, query-cache persistence, prefetch, the SDK transport. `mutations/` holds each domain's offline writes. |
| `app/service-worker` | Service worker of the installed PWA: Workbox app-shell precaching, SPA offline navigation, runtime asset caching, and Web Push. |
| `app/components/medication` | The Stock screen: `StockArea` (shared header, tabs and filter bar of the three stock routes), batch rows, the batch dialogs (add, edit, adjust, split) and `StockLogSheet`. |
| `app/components/orders` | The pharmacist's orders: `OrderQueueCard` (one patient's pending orders), `OrderHistoryTable`, `ChangeBatchDialog`, and the order, cancel and medication-picker pieces shared with the consult form. |
| `app/utils` | Framework-free logic ported from SaBai.Web (UUIDv7 generator, formatting, vitals, splits, eyesight, dental mapping). |

## Old design

A one-for-one copy of `SaBai.Web` still lives under `/classic`. **Try the new
design** in its sidebar switches to the new shell; the choice is remembered on
the device, and links then open the matching new-design page. The old design has
no offline mode: it sends writes already queued in the new design but downloads
nothing. Page titles never contain patient names in either design. See
`app/classic/README.md`.

## Long lists

List pages (patients, referrals, bills and ledger, orders, stock, brands,
ingredients, a batch's log) keep every row in memory, so
counts, filters and offline search see all of them, but render a page at a time
with `useIncrementalList`; `<InfiniteListSentinel>` at the end of the list adds
the next page as it nears the viewport (or on its button). Back to a page shows
as many rows as before. The audit log is paged by the server and loads older
pages the same way.

## File preview

Images (JPEG, PNG) and PDFs open over the page in `FilePreviewDialog` (mounted
once in the default layout) instead of downloading: chat attachments (also
those not sent yet), a patient's files, dental attachments and the mouth photo,
and the consult and referral PDFs. A file link calls `previewOnClick`; a
Ctrl/Cmd click still opens the link itself, and a Word document is always a
download. Several files (one message's, one patient's) can be paged through.

PDFs are drawn by PDF.js (`PdfPages`, `utils/pdfjs.ts`), because mobile
browsers show no PDF inside a page. It is loaded on the first PDF; its worker
is precached with the app, and its data files (image decoders for scans, fonts,
character maps) are served from `/pdfjs` and cached by the service worker when
first used. The old design still opens files in a new tab.

## Live updates

Nobody has to reload a page to see what a colleague saved (an installed app has
no reload button). `useLiveStream` (default layout) listens to the API's
`/live/stream` server-sent events:

- **`change`**: a request saved data. The event names the *areas* it touched
  (`orders`, `medication`, `patients`…; `SaBai.API/Live/DataAreas.cs`), never a
  record. `offline/liveRefresh.ts` maps each area to the query-key roots that
  show it and refetches those that are on screen, gathering a burst of notices
  into one refetch; the rest are marked stale and refetch when opened.
- **`broadcast`**: a clinic broadcast (a chat message), shown as a toast unless
  the chat is open on it.
- **`shutdown`**: the last event before the API goes down for an update
  (`{"expectedDowntimeSeconds":30}`, clamped to 1-120; the server then closes
  the stream). `offline/connectivity.ts` opens an *updating* window: see
  Offline. The stream is reopened as soon as the server is reachable again.

Missed events are not replayed, so everything on screen is refetched when the
stream reconnects, when the app returns to the foreground after 10 seconds or
more away, and once a minute while the stream cannot be opened. A new entity on
the API needs an area (a test fails otherwise); a new query key that shows an
area's data needs adding to `AREA_QUERY_ROOTS`. The old design does not listen.

## Offline

The REST API is the only read and write path; offline support is in the client
(`app/offline`, unit-tested in `test/offline`).

- **Reads**: the Vue Query cache is saved to IndexedDB and restored before the
  app renders (`queryPersistence.ts`), kept for 7 days and dropped when the
  build changes. A failed refetch keeps showing the cached data. Queries with
  `meta: { persist: false }` are not saved. Each domain registers what to
  download for offline use (`registerOfflinePrefetch`); it runs after sign-in
  (at most every 30 minutes) and from *Download for offline use*.
- **Planned updates**: after `shutdown` the server is still treated as offline
  (queries pause, writes queue), but flagged `updating` for the announced time:
  it is probed every 2 s, and the banner/badge say "Server is updating" (neutral,
  no yellow app bar, no "went offline" toast). The window ends when the server
  answers after having been seen down (outbox replays), or at the deadline; if
  still unreachable then, the normal offline signalling appears.
- **Writes**: a write that cannot reach the server goes into the **outbox**
  (IndexedDB) and is replayed in order when the connection is back. The UI is
  updated at once by editing the query cache. Every write, sent at once or
  replayed, that changes an existing record carries `If-Unmodified-Since`: the
  server time at which the cached data showing that record was fetched (its
  `baseQueries`, e.g. the patient record for a patient edit; never the other
  lists the edit touches). The server answers `412` when someone else changed
  that record since. Sent at once, a `412` undoes the edit and reloads the
  record: if it is still what the user saw, the write is made again without
  a message; only if it differs is the user asked to check it and save again.
  Replayed, a `412` puts the item in *conflict*.
  Another `4xx` *rejects* the item. A server error (`5xx`) stops the run and it
  is tried again later; after 5 such runs in a row the item is rejected. A
  later write for the same record, or one that needs a record a failed write
  creates (a vitals record for a registration that was rejected), waits behind
  it; writes to other records (the same visit's eyesight) go ahead.
  `/settings/sync` lists pending items and offers *Overwrite* (resend without
  the header), *Retry* (also *Retry all*) and *Discard*. Discarding a waiting
  created record takes it off the screen at once, offline too; other discarded
  changes go with the next refresh from the server.
- **Per user**: each queued write belongs to the staff user who made it and is
  only sent while they are signed in. If someone else signs in on the device
  (e.g. after a session expired; a `401` during replay sends the user to the
  login page), the cached data of the previous user is dropped and their
  writes stay parked — listed on `/settings/sync`, discardable by an admin —
  until they sign in again.
- **Connection**: decided by real request outcomes (fetch failure, timeout,
  `502/503/504` from the proxy), not `navigator.onLine`, plus a probe of
  `/api/healthcheck` while offline or while writes are waiting.
- **Warnings**: the user is told at once when a change of theirs is not on
  the server. While offline, the app bar turns Sa'Bai yellow (brand primary)
  so the whole bar — not only the sync badge — shows there is no connection.
  `SyncWarningBanner` stays under the app bar while there is no connection
  (amber when nothing is waiting: reading saved data is fine; red when writes
  are waiting), while a write is in conflict or was refused, and when waiting
  writes have not gone out for 8 seconds while online. A toast announces
  losing and regaining the connection and each write that fails to sync (that
  one stays until dismissed). A save that is queued shows a warning ("Not
  sent yet"), never the success message. To notice a lost connection before a
  save fails, the healthcheck is also probed every 15 seconds while the app is
  on screen, and when it comes back on screen. The rules are in
  `app/offline/syncWarning.ts`.
- **Sign-out** warns about the user's unsent writes, then deletes them, the
  saved cache and cached patient photos (they hold patient data), in every
  open tab. Other users' parked writes stay.

To make a write work offline:

1. Define it once at module top level in `app/offline/mutations/<domain>.ts`
   with `defineOfflineMutation({ key, describe, send, optimistic, onSuccess, recordIds })`,
   and import that file from `app/offline/mutations/index.ts`. `recordIds` are
   the records it creates or changes; add `dependsOn` for records that must
   exist first (the visit of a vitals record), `baseQueries` for the query the
   form shows (what the conflict check is based on) and, for a create,
   `revert` to take it off the cache by id when it is discarded.
2. Put everything `send` needs in `vars` (they are stored as JSON). For a create,
   generate the id on the client with `uuidv7()` and send it in the body (the
   API's create endpoints accept it and are idempotent on it).
3. In `send`, spread `...requestOptions(ctx)` into the SDK call so it carries
   `If-Unmodified-Since`.
4. Write `optimistic` as idempotent, immutable cache edits by id (upsert/remove)
   into every query a following screen reads.
5. In the component: `const { mutateAsync } = useOfflineMutation(def)`, then
   `notifySaved(await mutateAsync(vars), '… saved')`. Server errors are thrown
   as before. `app/offline/mutations/villageCodes.ts` is the worked example.

The service worker precaches the app shell, so the app opens offline. Nitro
proxies `/api/*` to `NUXT_API_URL` (`SaBai.API`).

Auth is an HttpOnly session cookie (`sabai.auth`) set by the API's
`POST /auth/login` (ASP.NET Core Identity) and passed through the `/api` proxy,
so no token is handled in JS. `middleware/auth.global.ts` asks `/auth/whoami`
who is signed in (cached by Vue Query), guards routes and admin-only pages
(`definePageMeta({ requiresAdmin: true })`), and any 401 returns to
`/login?redirectTo=…`. Login asks for an authenticator code when the account has
two-factor on. Admins manage staff under Settings → Staff Users
(`pages/settings/users.vue`: create, edit roles, set passwords, lock/unlock,
reset two-factor); everyone can change their password and set up two-factor
under My Account (`pages/account.vue`). The selected village is
stored under the same `localStorage` key (`villageCodeState`).

## Keyboard

| Keys | Action |
| --- | --- |
| `Ctrl/⌘+K` or `/` | Universal search (see below). ↑/↓ move, Enter opens, Shift+Enter opens the patient record, Esc closes. |
| `Ctrl/⌘+S` | Save the current form or dialog. |
| `Enter` | In a form field: move to the next field (forms never submit on Enter). |
| `Ctrl/⌘+B` | Collapse / expand the sidebar. |
| `?` | Shortcut help. |
| `←`/`→` | Change the answer in a choice group (selecting the active answer again clears it). |
| `Esc` | Close a dialog, cancel an inline table edit (Enter saves it), or go back to the parent page. |
| `↑`/`↓` | Referrals list: move between referrals (↓ from the search box enters the list); Enter opens one, and Esc on it returns to the same row. |
| `1`–`4` | Referral: go to the booth, party, payment or outcome step. |

The referral page is one form like the station forms: status, booth, party,
payment and outcome are always editable and `Ctrl/⌘+S` saves every part that
changed (each through its own endpoint, so only changed parts are sent).

## Sidebar

Five sections, defined once in `app/utils/navigation.ts` (`NAV_GROUPS`):
**Patients** (Scan face, Patient list), **Stations** (Vitals, Vision, Consult,
Dental), **Pharmacy** (Stock, Orders), **Referrals** (Referral list, PN bills)
and **Admin** (Analytics, and Settings with its pages nested). Sidebar labels are sentence
case (`navLabel`); a page keeps its own title (`name`), which is what universal
search lists. Stock also stands for the brands and active-ingredients routes
(`alsoActiveOn`), and the pharmacy filter of the patient list is no longer a
sidebar entry (Orders is the pharmacist's queue); those three pages stay in
universal search.

## Medication quantities

A quantity is always shown with the active ingredient's unit
(`formatQuantity(quantity, unit)` in `app/utils/quantity.ts`: "10 tablets",
"1 tablet", "5 mL"; `quantityUnit` for the suffix inside a number field), so an
order of "1" is never ambiguous: stock on hand / reserved / available, the
low-stock level, order quantities and their batches, every dialog and the
pending-change descriptions on `/settings/sync`. Order, pharmacy-queue and stock
responses carry `unitOfMeasurement`. The medication picker on the consult form
and in the order dialog (`components/orders/IngredientPicker.vue`) is searchable
by ingredient name and by brand name (`brandNames` on
`GET /medication-stock/by-ingredient`, which every role that can order may read).

## Pharmacy: stock and orders

**Stock** is one screen with three tabs that keep their own routes
(`/medication-stock`, `/medication-brands`, `/medication-active-ingredients`);
`components/medication/StockArea.vue` gives them the same header, tab strip,
search/filter bar and primary action.

- **Batches** lists every batch under its active ingredient, by brand and
  earliest expiry (`app/utils/stockView.ts`). The ingredient row shows what is
  available, reserved and on hand against its low-stock level ("Low at"); a
  batch shows its expiry flagged when past or within 90 days
  (`EXPIRING_SOON_DAYS`), location and status. Filters: low stock, expiring
  soon, expired, status, and a search over ingredient, brand, location and
  remarks. An ingredient with no batch at all is listed as out of stock.
- Per batch: **Log** opens `StockLogSheet` (a side sheet): what was dispensed
  from the batch — patient (a link to the record), quantity, who and when, with
  the total — or *All changes* (added, split, adjusted, edited, dispensed, with
  the quantity left). Rows the API writes together are one event
  (`app/utils/stockChanges.ts`). **Manage** holds *Edit details* (location,
  status, remarks), *Adjust quantity* (remove, add or set the counted total
  after a stock count; `POST /medication-stock/{id}/adjustments`) and *Split
  batch*.

**Orders** (`pages/orders.vue`) opens on the pharmacist's queue: pending orders
by patient and visit, each with the batches it will be dispensed from. The
other cells are the history (dispensed, cancelled, all); the view is kept in
the URL (`?view=dispensed`).

- A visit is packed first (*Pack* on a medication, or *Pack all*) and can be
  dispensed only once every medication is packed.
- *Dispense* uses the batches shown. They are the system's (earliest expiry
  first) unless the pharmacist chose others.
- *Change batch* (`ChangeBatchDialog`) lists the candidates from
  `GET /orders/{id}/allocation-options`. One tap on a batch takes the whole
  order from it (or all it has, the rest from the next ones); the quantity
  fields split it by hand, with a running total and *Reset to system default*.
  *Save choice* keeps the order pending (`PUT /orders/{id}/allocations`);
  *Save and dispense* does both at once (`PATCH /orders/{id}` with
  `allocations`). The rules are in `app/utils/allocationChoice.ts`; the server
  checks again and its refusal is shown in the dialog. It needs a connection
  (the candidates are never read from the offline cache); dispensing from the
  batches already reserved works offline as before.

## Patient journey and station backlog

Every visit moves through **Vitals → Vision → Consult → Dental (optional) →
Pharmacy (optional)**. The API returns where each visit is (`journey` on
`/patients/{id}/visits`, `lastVisitJourney` on `/patients/with-latest-visit`)
and `<JourneyTracker>` shows it the same way everywhere: done steps in green,
the next step highlighted, optional steps dashed. Every step links to that
station's form for the same visit, so a patient can be sent on from any screen.

- **`/patient` is the one patient list.** Unfiltered it shows every patient and
  their latest visit's journey; a row opens the patient record. A station card
  (or a sidebar *Stations* link) opens `?station=vitals|vision|consults|dental|pharmacy`
  with two sections: **Waiting for `<Station>`** on top (earliest arrival
  first) and a collapsible **Completed & other patients** section below, with no
  calendar-day split so clinics running past midnight are unaffected; a row
  opens that station's form. Each row is one link, so there are no per-row
  buttons. `/vitals`, `/vision`, `/consults` and `/dental` redirect there; they
  used to be four near-identical lists.
- **Starting a visit** works without the camera too: Scan Face has a *Find
  patient* search (name, any form of the ID, ID number, phone or village — the
  same index as the universal search), and the patient record has a *New Visit*
  button in its banner. Both use `<StartVisitButton>`, which asks before opening a second
  visit for someone who already had one opened recently.
- **The patient record** (`/patient/:id`) shows the current visit's journey
  (each step opens that station), the journey of every past visit, and the
  patient's details, edited in place with a save bar like the station forms.
- **Station screens** show the journey beside the visit picker, under the
  patient banner.

The journey is five equal cells (done in green, the next step filled, optional
steps dashed), each a link to that station for the visit. On station screens
and the patient record it starts collapsed to a one-line summary ("Next:
Vision · 1 of 3 done").

## Visual hierarchy

Every screen reads in the same order: what you are looking at (page title,
patient banner), where to work (the form or the queue), then what to glance
at (history, summaries). Size, weight and colour step down in fixed levels,
and space between groups is always larger than space within them.

**Type levels.** Each level is one step bigger or heavier than the one below,
so no heading is quieter than the text it introduces.

| Level | Classes | Where |
| --- | --- | --- |
| Patient name | `text-2xl font-bold` | `PatientBanner` |
| Page title | `text-xl font-bold` | `PageHeader` h1, visible on every screen (station screens too) |
| Section | `text-base font-bold text-chrome` | `AppPanel` title in the blue band |
| Subsection | `text-sm font-bold text-foreground` | `FormSection` h3: parts of a form or panel. Never muted, never uppercase |
| Body, values | `text-sm`, key values `font-semibold` | |
| Field label | `text-xs font-semibold` | `FormField`/`Label` only |
| Meta, hint | `text-xs text-muted-foreground` | dates, counts, hints. Never headings or safety information |
| Status | `StatusBadge` (`text-xs font-semibold`) | |

On phones and touch screens, body text grows to 19px, so section titles step
up to `text-lg` and subsections to `text-base` (`touch:`). That keeps every
heading bigger than the text under it. Don't use arbitrary sizes
(`text-[0.875rem]`…); use the scale.

**Panel tones** (`<AppPanel tone>`). They say how much a panel asks for attention.
- `primary`: the one place to work on the screen (the consult form, the
  orders queue, the current visit). It has a navy header like the app bar.
  Use it at most once per screen.
- `default`: a section of the work. It has the blue band.
- `reference`: context to glance at (previous consults, files, privacy,
  summaries). It has a grey header and a plain-weight title, so it steps back
  from the form. Collapse it when it is optional.
- `warning`: something needs fixing first (sync problems).

**Spacing rhythm** (4px base):

| Space | Value |
| --- | --- |
| Label to control | `gap-1.5` (`FormField`) |
| Fields within a group | `gap-3`, columns `gap-x-4` |
| Groups within a panel | `gap-5`, divided by a rule (`FormSection` in a `flex flex-col gap-5`) |
| Panel body padding | `p-3 sm:p-4` (`AppPanel`) |
| Panels and page regions | `gap-4`. The page root is `flex flex-col gap-4`; `PageHeader`, `PatientBanner` and panels have no outer margins |
| Table and list rows | `px-3 py-2` |

**Actions.** A screen has one solid primary button (Save in the `SaveBar`,
Dispense all, Start visit). Other actions are `outline`, and minor or per-row
actions are `ghost` or `link`. Destructive and rare row actions go in a menu.
`success` green is only for the action that completes the step.

**Status and flags.** `StatusBadge` tones mean the same thing everywhere.
- success: done
- warning: waiting or needs a look
- danger: failed, out or critical
- info: in progress
- neutral: ordinary

The ordinary state of a row (Active, Open) is neutral or not shown, so the
exceptions stand out. Abnormal clinical values are bold and in the severity's
colour (destructive for critical, warning otherwise), on a tint, and they look
the same on entry and in summaries. Like Epic's result flags, a `FlagMark`
after the value says which way it is off: `H` / `L` for high / low, doubled
(`HH` / `LL`) when critical, and `!` / `!!` for a finding with no direction
(diabetes history, low vision). Critical marks are filled red and warnings
outlined amber, so neither severity nor direction depends on colour, and
screen readers hear "high", "critically low"… (`utils/clinicalFlags.ts`).

**Pinned patient strip.** When the patient banner scrolls under the app bar,
a one-line strip (`PatientStickyStrip`, part of `PatientBanner`) pins under it
with the name, ID, age/sex, visit and drug allergy tag, like Epic's Storyboard,
so the patient never leaves the screen. It is out of flow and `aria-hidden`
(the banner stays the accessible source), and publishes its height as
`--patient-strip-h`: sticky bars under the app bar use
`top: calc(var(--app-header-h) + var(--patient-strip-h, 0px))`.

**Filters** sit in a `FilterBar`, a grey strip attached to the top of the list
they filter. Never use a panel with a band header for filters. **Key figures**
use `StatTile`.

## Collapsed sections

Reference and good-to-have sections start collapsed so screens show the work
first: the station journey, the record's current visit and visit history,
profile photo, previous consults, growth charts, and the optional vitals
remarks (open when they already hold text). The header keeps a
one-line summary; opening or closing one is remembered on the device
(`AppPanel collapsible collapse-key="…"`, `usePersistedToggle`). Collapsed
content stays mounted, so typed input is kept.

## Drug allergies

The free-text answer is split into separate allergies
(`parseDrugAllergies`: commas, semicolons, slashes, new lines, "and"). Lists
show a small solid red tag with the first allergy and a "+N" count (an
*Allergies* column on laptops). The patient banner ends in a full-width red
band, like an allergy wristband, listing every allergy as plain text — never
hidden behind a click. "None"-style answers show a quiet "No known drug
allergies" line; an empty answer shows an amber prompt to ask the patient.

Dental waits for patients who were referred or have finished their consult.
Pharmacy waits for undispensed orders.

### Wait estimates

Each station card shows how backlogged the station is: how many are waiting
and roughly how long someone sent there now would wait (waiting ÷ the
station's pace, `app/utils/waitTime.ts`). There are no per-patient estimates.
The pace comes from:

- **Measured throughput**: patients finished per minute in the last hour (or
  the last 12 hours, if the last hour has fewer than 3), from when each record
  was saved.
  The API stamps `RecordedAt` on vitals, eyesight and dental records; consults
  and dispensed orders already have timestamps. This includes however many
  staff work the station.
- **Fallback: form timing.** With too little throughput data, the estimate
  uses how long station forms take on this device: from the first key press or
  tap to the save, scaled up for a partly filled form
  (`app/utils/serviceTime.ts`, stored in `localStorage`, last 24 h).

## Universal search

One box (header, `/` or `Ctrl/⌘+K`) for patients, sections and actions, built on
[MiniSearch](https://lucaong.github.io/minisearch/) (`app/utils/search.ts`):

- Patients match on name, any form of their ID (`12`, `0012`, `PC0012`),
  identification number, phone (separators ignored) and village; prefix
  matching plus typo tolerance for words (never for numbers).
- Sections match on clinical keywords too (`bp` → Vitals, `glasses` → Vision).
- With an empty query it lists recently opened patients.
- On a station page, Enter opens the patient in that station; each result also
  has Record / Vitals / Vision / Consult / Dental quick links.

## Drafts

Every clinical form (vitals, vision, consult, dental, registration, edit
patient) autosaves unsaved input to `localStorage` (`useFormDraft`), so a
reload or closed tab does not lose work. A restored draft is announced with a
"Discard draft" button; drafts clear on a successful save, expire after 24h,
and — together with recent patients — are wiped on sign-out because they hold
patient data.

## Installable app and notifications

The app is an installable PWA (`@vite-pwa/nuxt`, `pwa` in `nuxt.config.ts`) so
that notifications can reach phones and desktops.

- **Manifest and icons** (`/manifest.webmanifest`, `public/pwa-*.png`,
  `apple-touch-icon.png`): the app installs from Chrome/Edge (desktop and
  Android) and from Safari's *Add to Home Screen* / *Add to Dock*. iOS and
  iPadOS deliver Web Push only to the Home Screen copy (16.4+).
- **Service worker** (`app/service-worker/sw.ts`): shows a notification for
  every push message and opens the app at the message's `url` when it is
  tapped. It also precaches the app shell and caches patient photos (see
  Offline); other `/api` requests pass through untouched. It also runs under
  `pnpm dev`.
- **Message format** (`app/utils/pushPayload.ts`, `PushNotification` in the
  API): a JSON body `{ title, body?, url?, tag?, requireInteraction? }`. `url`
  must be a path in this app; anything else opens the home page.
- **Turning them on** (My Account → Notifications,
  `components/account/NotificationSettings.vue`, `usePushNotifications`): a
  button asks the browser for permission and subscribes the device, with a
  test notification and a way to turn them off. It says why when they cannot
  work: an iPhone/iPad tab that is not on the Home Screen, a blocked
  permission, an unsupported browser, or a server without keys. Notifications
  are per device and belong to whoever is signed in: signing out turns them
  off on that device.
- **Chat window** (app bar button, `components/chat`, `useChatWindow`): a
  panel floating at the bottom right (full screen on phones) over whatever page
  is open. It is not a modal: the page and the keyboard shortcuts keep working,
  and Esc inside it closes it. `?chat=general` or `?chat=inbox` on any URL
  opens it (broadcast pushes link there; `/settings/notifications`, where
  broadcasts used to be sent, now just opens it). The app bar button shows
  how many messages and notifications are unread.
  - **General**: clinic broadcasts as a group conversation (`useChatConversation`,
    `utils/chat.ts`). Typing a message creates and publishes a broadcast (first
    line = title, the rest = body; severity from the button beside the box), so
    it reaches every staff member on screen and as a push. Your own messages
    are on the right; one whose publish failed shows *Not sent* with a retry.
    The paperclip (or pasting into the box) adds up to 5 files or images to a
    message: PDF, JPEG, PNG or DOCX, 25 MB each, the same rules as clinical
    files. They are uploaded after the broadcast is created and before it is
    published; if the upload fails the draft is deleted and the message stays
    in the box. Pictures show in the conversation, other files as a download
    link. A message with files and no text is titled after them (the file
    name, or "3 files"), which is what its push notification shows.
    You can delete your own messages (admins any). Which messages you have
    seen is kept per user in `localStorage`; a device that never opened the
    chat starts with the history seen. A broadcast that arrives while the
    conversation is on screen gets no toast; otherwise the toast has *Open chat*.
  - **For you**: your notification history (`useNotificationInbox`): the
    server keeps a copy of every role notification (new orders for
    pharmacists, new referrals for PNs) per recipient, whether or not push is
    set up or reached the device, with its read state. Opening the tab marks
    what it shows as read (highlighted until you leave); tapping one opens its
    page.
- **API** (`SaBai.API/Endpoints/Push`, `SaBai.API/Endpoints/Broadcasts`, `SaBai.API/Push`):
  `GET /push/config` (public key, whether push is on), `PUT /push/subscriptions`,
  `POST /push/subscriptions/unsubscribe`, `POST /push/test`, `GET /broadcasts`,
  `POST /broadcasts`, `POST /broadcasts/{id}/publish`,
  `POST /broadcasts/{id}/attachments` (multipart `files`; sender only, before
  publishing), `GET /broadcasts/{id}/attachments/{attachmentId}/content`, and the inbox:
  `GET /notifications` (yours, newest first, with the unread count) and
  `POST /notifications/read`. `PushNotifier.NotifyRoleAsync` saves the inbox
  rows (`StaffNotification`) before pushing; a save there announces the
  `notifications` live area, so open apps reload their inbox. Push subscriptions are
  called through `app/utils/pushApi.ts`, while broadcasts use `@sabai/sdk`. Publishing
  a broadcast pushes it to all staff devices via `PushNotifier.NotifyEveryoneAsync`.

Notifications stay off until the API has a VAPID key pair. Generate one with
`npx web-push generate-vapid-keys` and set `Push__PublicKey`, `Push__PrivateKey`
(a secret) and `Push__Subject` (a `mailto:` address or `https://` URL) on the
API; in the Aspire deployment these are the `pushPublicKey`, `pushPrivateKey`
and `pushSubject` parameters. Changing the keys later means every device has to
turn notifications on again. Push needs HTTPS (or `localhost`), and the API
needs outbound HTTPS to the browsers' push services. Devices may only subscribe
through the push services listed in `PushSettings` (Google, Mozilla, Microsoft,
Apple); override with `Push__AllowedHosts__0`, `__1`, … if a browser uses another.

## Screen sizes

- **Laptops (13–15")**: the patient list is a column grid (patient, ID,
  age/sex, arrival time and time in clinic, journey) with ~40px rows, and data
  tables use ~36px rows. Station screens put the visit picker and journey in
  one strip under the patient banner so the form starts higher. Text uses 13px
for compact UI text and 14.5px for body text.
- **Tablets**: below 1100px the sidebar starts as an icon rail (Ctrl/⌘+B or the
  toggle expands it; the choice is remembered). The patient list folds ID, age
  and arrival into one line under the name, with the journey beside it.

## Phones

Below 640px (or on any touch screen) the dense desktop sizing steps up: body
text 15px, labels/hints 14px, inputs 16px (no iOS zoom-on-focus) and every
control 44px tall. Form grids collapse to one column (short numeric vitals stay two
per row), the app bar shows the section name, a village chip (colour and code) and a
search icon instead of the search box, the sidebar becomes a
drawer, worklists become tappable rows, wide tables (stock, ingredients,
brands, village codes) stack into labelled cards, dialogs go full-screen and
the save bar sticks to the bottom with full-width buttons. Keyboard hints are
only shown on wide screens with a mouse.
