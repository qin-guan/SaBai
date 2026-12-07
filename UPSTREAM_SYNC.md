# Upstream sync

SaBai is a port of [NUS-Project-SaBai/project-sabai](https://github.com/NUS-Project-SaBai/project-sabai).
Merges to upstream `dev` are ported here daily.

Last synced upstream commit: `612f985`

## Mapping upstream changes

| Upstream                          | Here                                                                 |
| --------------------------------- | -------------------------------------------------------------------- |
| tRPC router procedure             | FastEndpoints slice in `SaBai.API/Endpoints/<Area>/<Action>/<Verb>/` |
| `trpc.*.useQuery/useMutation`     | `@sabai/sdk` client + TanStack Query (regenerate with `pnpm generate` in `SaBai.Sdk`) |
| Drizzle schema / Supabase migration | EF Core entity in `SaBai.API/Domain` + migration in `SaBai.API/Data/Migrations` |
| Supabase storage                  | RustFS (S3)                                                          |
| Face search (Supabase/pgvector)   | Qdrant                                                               |
| Supabase auth / RLS policies      | ASP.NET Core Identity (cookie sessions) + `Roles(...)` on each endpoint |
| Root `src/`, `package.json`       | `SaBai.Web/`                                                         |

## Notes

- Upstream #303 (Supabase Realtime `SELECT` policy for the `notifications` topic) has no
  equivalent here: there is no Realtime channel, and broadcast endpoints already require an
  authenticated staff role.
- Upstream #278 changed `.husky/pre-commit` to run `lint-staged`; only the `lint-staged`
  config was ported because this repo has no husky hook.
- Upstream #243 logs stock changes with a Postgres trigger. Here the same rows are written in
  code via `Domain/StockChangeLog.cs`, in the same `SaveChanges` as the stock edit, so the
  current staff user is recorded without session variables. Dispensing an order writes its own
  quantity rows, tagged with the order (`StockChange.OrderId`), so medication history lists them
  once, as the order (upstream has no equivalent flow yet).
- Upstream #286 (friendly duplicate village code error) was already covered: the API returns
  409 with a message and the modal shows it.
- Upstream #307 (`pnpm install --frozen-lockfile` in CI) was already covered by
  `SaBai.Web/Dockerfile`; no CI workflow here installs pnpm packages.
- Upstream #287 adds patient files on S3 with presigned upload/view URLs (to avoid Vercel's
  4.5MB request cap). Files here already exist and stream through the API to RustFS, so only
  upstream's upload rules were ported: PDF/JPEG/PNG/DOCX only, non-empty, up to 25MB.
- Upstream #327 and #332 add dental tables (`dental`, `dental_diagnosis`). They overlap
  `DentalConsult` here (qin-guan/SaBai#7), which already covers more (diagnoses on the record,
  treatment dates, referral) and models a few fields differently, so the model was kept as is.
  Upstream's `image` column became `DentalConsult.ImageFileId`, a foreign key to the shared
  `Files` table (`StoredFile`, formerly `ClinicalFile`), with the bytes in RustFS like every
  other file. Upload with `POST /files`, then link it by id in `PUT /visits/{id}/dental`.
- Also ported from that range, so don't redo them: #318 (zod, already newer here), #328
  (spacing and breadcrumbs), #330 (stock page buttons), #311 (broadcast list `limit`/`since`).
  `pnpm generate` works again: `@kubb/plugin-fetch` is 5.13.0, the release that goes with kubb
  5.16.0 (5.5.6 predated its plugin API). Set `SABAI_OPENAPI_URL` to generate from an API on
  another port.
- Upstream #336 (undici bump) only changes upstream's lockfile for a transitive dependency. This
  repo's lockfile resolves undici on its own, so there is nothing to port.
- Upstream #308 (`publishBroadcast` helper posting to Supabase Realtime) has no equivalent here:
  there is no Realtime channel.
- Upstream #340 (Khmer font) is already covered for `SaBai.Web.Nuxt` by qin-guan/SaBai#27 (Noto Sans
  Khmer in `main.css`, and Khmer fonts for the consult PDF). It is not applied to `SaBai.Web`.
- Upstream #301 (referrals frontend) and #256 (referral creation in consult form): The referral UI
  (referral list page at `/referrals`, detail page at `/referrals/:id`, `ReferralStateDropdown` component,
  and "Referrals" navigation item) and referral creation in the doctor's consult form are fully implemented
  in `SaBai.Web.Nuxt`. In addition, consult PDF generation and download (upstream #47) are integrated across
  the consult form, previous consults cards, and referral pages.
- **Offline use & UUIDv7 PKs**: All clinic domain entities in `SaBai.API` use `Guid` (UUIDv7) primary and
  foreign keys instead of `int` identity keys (while keeping `Patient.Number` as a Postgres identity column for
  human-readable card IDs). The REST API is the only read and write path. `SaBai.Web.Nuxt` keeps fetched data
  in a persisted query cache and queues writes made offline, replaying them later. To support that, create
  endpoints accept an optional client-chosen `id` and return the existing record when the same create is sent
  again, and a write that carries `If-Unmodified-Since` gets `412 Precondition Failed` when it would change a
  record another user changed after that time (`ITrackedEntity` and `AppDbContext`).
- Upstream #329 (stock edits): ported as API rules, on top of this repo's reservation model (see
  #312 below). A batch's reservations are a quantity (`ReservedQuantity`), not a status, so the
  statuses are only active, discarded and donated. While a batch holds reservations: an adjustment
  can't take its quantity below what is reserved, its status can't leave active, and a split moves
  only its unreserved units (409 for each).
- Upstream #339 (medication brands): its UI part is ported in `SaBai.Web`. Its API change makes
  `remarks` optional and stores blank remarks as null. That was not ported: the brand API
  deliberately requires `remarks` ("may be an empty string") and changing it alters the contract.
- Upstream #346 (broadcasts send): only the list fix was ported: with `since`, every newer
  broadcast is returned and `limit` is ignored (`limit` still caps the list without `since`).
  Not ported: the Supabase Realtime outbox publish, the 5000-character body cap (it exists to stay
  under Realtime's payload limit) and `senderName` (needs the held `users` table, #342).
- Upstream #368 (source-map-js) is a transitive lockfile bump for upstream's Next app: nothing to port.
- Decisions (owner): upstream UI changes are ported into `SaBai.Web` (Next.js) one by one on request;
  `SaBai.Web.Nuxt` is not touched by the daily sync; on request a gap pass ports what it lacks (last one: below). Ordering follows
  upstream #312: orders are for an active ingredient (no brand), stock is reserved when the order is
  placed (earliest expiry first, across brands), cancelling or deleting releases it, the first order
  wins. Beyond upstream: a pending order's quantity and ingredient can be changed (re-allocated),
  and dispensing is status `DISPENSED` (was `APPROVED`). The model is `MedicationStock.Quantity` /
  `ReservedQuantity` with an `xmin` concurrency token, `OrderAllocation` rows, and
  `Data/OrderLifecycle.cs` for every step. Upstream #342 (`users` table) is skipped.
- Ported into `SaBai.Web` from the held range: #301 (referral pages), #285 (toast inside modals),
  #338 (splitting modal), #339 (medication brands page), #367 (remark overflow), #262 (visit
  summary panel), #358 and #360. #335 and #337 (dental pages) were reviewed and skipped: this repo's
  dental UI already does more.
- #312 frontends: `SaBai.Web` has upstream's ingredient ordering form (Add Order modal in the
  consult form) and reserved/available on the stock page; its orders page is the pharmacist queue
  ported from upstream #369. `SaBai.Web.Nuxt` has the full flow: ordering by ingredient in the consult form,
  change/cancel of pending orders in previous consults, and the pharmacist queue with each order's
  allocations to pick from, dispense, change and cancel.
- Nuxt gap pass (reviewed through upstream `a233797`): every upstream change since the sync began
  was checked against `SaBai.Web.Nuxt`. Ported there: #367 (remarks wrap; multiline edit field in
  brand and ingredient rows; referral partners wrap; main's reworked stock rows already clamp
  remarks), #262 (visit summary grouped as anthropometric, cardiovascular and
  metabolic with urinalysis and clinical remarks; diabetes "Yes" in red; summary stays in view
  beside the consult form). Left alone: #376 (patient photo standardisation; Nuxt's compact list
  thumbnails are deliberate, owner to decide) and #285 (toasts inside modals; unverified, Nuxt has
  one global toaster). #338 was dropped: the reworked split dialog no longer shows a remarks field for the parent.
  Everything else was already present.
- Owner policy (from 2026-11-30): the daily run ports every upstream UI change into `SaBai.Web` on
  its own and lists it in the sync PR. It stops to ask only when a change alters API behaviour or
  has no equivalent here (Supabase Realtime, the `users` table).
- Ported into `SaBai.Web` from #364 to #387: #364 (View button), #376 (128px patient photos), #306
  (MiniSearch patient search, keyed on the API's `displayId`; GUID ids so no numeric id sort),
  #299 (details layout only; the owner chose to **keep the existing DOB rules**, so upstream's
  stricter DOB schema and `lib/utils/date.ts` were not ported), #344 (referral partners settings),
  #383 (notifications page), #374 and #379 (broadcast toast, collapsing mobile menu). #387 (vitest
  bump), #354, #246, #356 and #355 (Supabase/CI/`users` router) have nothing to port.
- Broadcast toasts (#374) use server-sent events instead of Supabase Realtime:
  `GET /broadcasts/stream` emits a `broadcast` event per broadcast that is published while the
  client is connected (`Push/BroadcastHub.cs`, in memory, so one API instance only). Both
  frontends show it as a toast; after a reconnect `SaBai.Web` catches up with
  `GET /broadcasts?since=`, `SaBai.Web.Nuxt` refetches the history. Upstream's `senderName` is
  shown as the creator's email (`createdBy`).
- #390 (dental history): ported the shared pieces into `SaBai.Web` (RHFRadio generic radio group with
  boolean values, vitals diabetes radio, severity pill and compose form constants). The dental
  history section and consultation form were not ported: `DentalForm` already shows the history
  and saves through `GET`/`PUT /visits/{id}/dental`, which replace upstream's dental router.
- #369 (pharmacist orders page) and #348 (edit patient details button) are ported into `SaBai.Web`.
  The orders page reads `GET /pharmacy/orders` and approves/rejects with `PATCH /orders/{id}`
  (`DISPENSED`/`CANCELLED`; the API moves the reserved stock, so upstream's router and schema
  change need nothing here). The queue shows no patient photo or village colour dot, because the
  response has no patient id or photo flag.
- #377 (mobile patient cards), #382 (referrals overview), #378 (patient documents) and #384 (native
  RHFDropdown) are ported into `SaBai.Web`. #378 uploads one file per `POST /files` request (the API
  rejects a whole batch on one bad file) instead of upstream's presigned S3 flow.
- #411 (index on visits `patient_id`, `date`) is `HasIndex(PatientId, Date)` plus the
  `VisitsPatientDateIndex` migration. It replaces the plain `PatientId` index, which the composite
  index covers.
- Not ported from that range: #392 (chief complaint; `DentalForm` and the API already have it),
  #396 (consult/order failure handling; `ConsultForm` already keeps the consult and names failed
  orders) and #413 (future DOB check on registration; the owner chose to keep the existing DOB
  rules).
- EF migrations: `dotnet-ef` must match the EF runtime (11.0.0-rc.3); the 10.0.12 Design package
  cannot load it. Generate with `Microsoft.EntityFrameworkCore.Design` temporarily bumped, then
  revert the csproj and keep the existing migration style (namespace `SaBai.API.Migrations`).
- Merges after `612f985` (the synced commit is held there because #405 is undecided; do not
  redo the ones listed here): #409 (referral booth section, saves through
  `PATCH /referrals/{id}/booth`), #407 (drug allergy in the order modal), #412 (take a photo for
  patient documents), #309 (link an existing patient on scan-face: enrols the new face, replaces the
  photo, deletes the old faces, then starts the visit, in that order rather than one transaction)
  and the client half of #405 are ported into `SaBai.Web`. #404 (dental clinical examination) was
  already covered by `DentalForm`.
- **Open decision, #405 (vitals validation):** `SaBai.Web` validates vitals with zod limited to what
  the API and DB can store (column maximums, whole numbers for blood pressure and heart rate). An
  explicit 0 is now sent as 0 (it used to become null). Upstream also rejects negatives and
  requires steps (0.1 for height and temperature, 0.01 for the rest). The .NET API enforces none of
  those, so adding them is an API behaviour change and waits for the owner.
- More merges after `612f985` (still held, do not redo): #385 (edit a consult within 24h through
  `PATCH /consults/{id}`; the owner asked for diagnosis editing, so the request takes an optional
  full `diagnoses` list: matching ids are updated, new ones added, missing ones removed, at least
  one required. There is no author check), #425 and #435 (dental diagnosis and remarks; `DentalForm`
  already covers them, and upstream's 255-character remarks cap would be stricter than the API's
  2000), #418 (referral runs table: schema only upstream, nothing uses it yet, so not ported).
- **Open decision, #429 (referral states):** upstream cut the states to New, Seen, Completed. The
  API enum also has Outgoing, CompletedSuccess, CompletedFailure and None, so following upstream
  changes the API contract and needs a data migration.
- **Open decision, #415 (gendered puberty on registration):** `SaBai.Web`'s registration page has no
  pediatric section (no scoliosis, pallor or puberty fields) and the create-patient request has no
  such fields, so there is nothing to port onto. Building it means either extending the API's create
  request or chaining the child-vitals and puberty calls after creating the patient.
- **Open decision, #385 author check:** upstream blocks other doctors from editing a consult
  (`isAuthor`); the API lets any doctor edit within 24h. Adding `isEditLocked` to the consult list
  response would also let the UI drop its own 24h constant.
- Merges after #418 (still held, do not redo): #423 (referral party section, saves through
  `PATCH /referrals/{id}/party`; upstream's single `referralOutcome` is two fields here, so the
  party textarea edits `ReferralPartyResults` and the page keeps the separate "Referral Outcome" row
  that saves through `/outcome`), #439 (dental treatment provided; `DentalForm` already has it, with
  a treatment date upstream lacks), #437 (dependency bump) and #401 (New Relic; this repo uses
  OpenTelemetry through Aspire) have nothing more to port.
- **Open decision, #430 (referral PDF):** upstream renders a referral PDF on the server. Porting it
  means a new API endpoint next to the consult PDF (`Endpoints/Consults/Pdf`), plus download buttons.
- **Open decision, #423 outcome fields:** keep both "Referral Outcome" and "Referral party results",
  or merge them into one (an API behaviour change).
- Merges #483 to #499 (Dec 6 to 7), ported (still held, do not redo): #483 (referral money section,
  `PATCH /referrals/{id}/money`; USD is sent as a number), #498 (drug stock link in the order
  form), #416 (dental mouth photo: `imageFileId` is now round-tripped by `toRequest`, which fixes
  `SaBai.Web` clearing a photo on every dental save), #440 (409 wording on the dental form), and
  #496 in part (expired-batch highlight on the stock page; the truncation/`table-fix` layout was left
  out because it depends on upstream's fixed-width table). #499 (RHFRadio whitespace) does not apply
  to the current RHFRadio.
- Open decisions from that range: #426 (stock list pagination and status ordering: needs
  `page`/`pageSize` and `{items,total}` on `GET /medication-stock`, ordering by status rank with
  "reserved" meaning `ReservedQuantity > 0`, and low-stock computed over all batches), #497 (short
  referral summary: needs a nullable `ReferralSummary` (255) on `Referral` with a migration and
  fields on the consult/referral create and read endpoints), #418/#420/#421 (referral runs: a new
  entity with endpoints and a run picker on referrals; no run API exists here), and the two large
  UI refactors #446 (UI consolidation, 70 files) and #453 (shadcn migration, 76 files).
- Not applicable: #478 (Supabase CLI), #443 (skills), #449 and #450 (tRPC error contracts and
  validation layering), #451 (query test patterns), #442 (tRPC performance work).
- Reviewed through `612f985`, plus the ports listed above. Later upstream merges are for the next
  run.
