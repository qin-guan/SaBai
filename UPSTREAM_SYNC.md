# Upstream sync

SaBai is a port of [NUS-Project-SaBai/project-sabai](https://github.com/NUS-Project-SaBai/project-sabai).
Merges to upstream `dev` are ported here daily.

Last synced upstream commit: `3531dc18` (upstream `main`, which now contains `dev`; sync from `main`)

## Mapping upstream changes

- **Owner rule (Dec 2026): model the schema efficiently, do not copy upstream's jsonb.** When upstream stores
  structured data as jsonb (e.g. `eyesight.low_vision_results`, #545), SaBai stores it as typed columns or
  tables; the API may return the same shape, and the importer and the legacy sync convert at the boundary.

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

## Merges after `612f985` (Dec 2026)

Every merge up to `3bc8948` has been ported or decided. Do not redo these.

Ported into `SaBai.Web` (and the API/Nuxt where noted):

- #377 mobile patient cards, #382 referrals overview, #378 patient documents (one `POST /files`
  per file, not presigned S3), #384 native `RHFDropdown`, #411 visits `(PatientId, Date)` index.
- #385 edit a consult within 24h through `PATCH /consults/{id}`. The owner asked for diagnosis
  editing, so the request takes an optional full `diagnoses` list (matching ids updated, new ones
  added, missing ones removed, at least one required). `IsEditLocked` is on the consult Get and
  ListByVisit responses and the UI uses it instead of its own 24h clock. No author check (the owner
  said no).
- #409 referral booth, #423 referral party (the page keeps both "Referral Outcome" and "Referral
  party results": the owner chose to keep both fields), #483 referral money, #407 drug allergy in
  the order modal, #412 take photo for documents, #309 link an existing patient on scan-face (an
  ordered sequence with clean-up, not one transaction), #498 drug stock link, #416 dental mouth
  photo (`imageFileId` is round-tripped), #440 dental 409 wording, #413 future date of birth on
  registration (client check only), #405 client half (zod limits matching the API and DB), #509
  low-growth warning, #502 and `548e9d3` Snellen guide, stock search (client-side), #496 expired
  batch highlight.
- #497 referral summary: nullable `ReferralSummary` (255, trimmed, blank to null) on `Referral`
  and `Consult`, accepted on consult create/update and `POST /referrals`, returned on every read.
  Both frontends show it. Editing a consult's summary through `PATCH /consults/{id}` also updates the
  summary on that consult's referrals (owner's choice), so the two copies never differ.
- SaBai only: a referral can be started from a saved consult (Add referral on each consult under the
  consult form, in all three UIs; any time, the 24-hour edit window does not apply). `POST /referrals`
  for a consult saved as not referred also sets the consult's `ReferredFor`, `ReferralSummary` and
  `ReferralNotes` from the referral, so the consult PDF, chart and amend form show it; a consult that
  already names a referral keeps its own. Keep this when porting upstream changes to referral creation.
- #418/#420/#421 referral runs: `ReferralRun` entity (date, time, accepting new referrals, unique
  date and time), `GET/POST/PUT/DELETE /referral-runs`, `POST /referral-runs/days` (09:00 and
  13:00), `POST /referrals` takes `referralRunId`, `PATCH /referrals/{id}/run`; referral reads carry
  `referralRunId`, `runDate`, `runTime`. Past dates are rejected on create and move (an existing run
  keeps its date); writes need Admin, Member or Pn. Both frontends have the picker and a
  management page.
- #430 referral PDF: `GET /referrals/{id}/pdf` (Admin, Member, Pn, Doctor; attachment, not
  inline). Download buttons in both frontends.
- #508 dental attachments: `DentalAttachment` link table, `GET/POST /visits/{id}/dental/attachments`
  and `DELETE .../{fileId}` (the dental consult must be saved first). Both frontends have the card.
- #404, #425, #435, #439, #392, #396, #440 (index), #499 and `04ac5ef` were already covered by
  `DentalForm`, `ConsultForm` or the API, or do not apply to the current components.
- One migration holds the schema changes above (`ReferralRunsDentalAttachmentsSummary`).

Decided not to port (owner): #426 (stock list pagination and ordering), #405 server rules
(negatives, steps), #429 (referral state cut), #415 (puberty at registration), #446 and #453
(large UI refactors), #496 table layout, #385 author check.

Not applicable: #437, #401, #478, #443, #449, #450, #451, #442 (dependency bumps, New Relic,
Supabase CLI, skills, tRPC internals and tests), #355 (`users` router, needs the skipped #342).

EF migrations: `dotnet-ef` must match the EF runtime (11.0.0-rc.3); the 10.0.12 Design package
cannot load it. Generate with `Microsoft.EntityFrameworkCore.Design` temporarily bumped, then
revert the csproj and keep the existing migration style (namespace `SaBai.API.Migrations`, class
name without the timestamp). Do not let the snapshot be reformatted: hand-apply the new entries.

Importer (`SaBai.Import`, field audit against upstream `3bc8948`, migrations 0032 to 0042): it now
imports every upstream column that has a SaBai counterpart, so the features above keep working with
imported data: referral booth/party/money fields, partner, run (`ReferralRun`, past dates kept) and
summary (on the referral and on its consult), `referral_outcome` into **both** `ReferralOutcome` and
`ReferralPartyResults` (upstream has one outcome column, SaBai two fields), every referral state by
name, dental referral fields, the dental mouth photo (`ImageFileId`) and attachments
(`DentalAttachment`), soft-deleted files (flagged deleted). A database older than migration 0042 is
refused. The tRPC source reads the new data through four more allowlisted queries. Orders are imported too, in
the model of the decisions above (for an active ingredient, stock reserved when the order is placed, cancelling
releases it, status `DISPENSED`): upstream's `orders` + `order_items` become `Order` + `OrderAllocation` on the
batches upstream reserved (whole rows, so a row's quantity is its allocation), pending orders reserve them
(`ReservedQuantity`), approved orders are created through `OrderLifecycle.Dispense` (quantity leaves once, rows
tagged with the order, so medication history lists them once), cancelled orders hold nothing; created and
dispensed times and the dispensing user come from upstream's stock change log (the consult's date when there is
none). Each order that does not fit (no items, rows that do not add up, ...) is reported with its upstream id; a
post-import check notes any batch or order that does not reconcile; a re-run only moves orders forward and never
undoes what SaBai did (details in the README, "Pharmacy"). The database source reads every order; the tRPC source
only `ordersRouter.listPending` (pending orders; it says so on every run). Upstream `stock_changes` are not copied
(SaBai's history views would double count them; the README says why). Columns with no SaBai counterpart (users'
team/year/role/remarks, `stock_changes`, `updated_at`, legacy `dental.image`) are counted in each run's notes; see
`SaBai.Import/README.md`, "Unmapped upstream data". When a port adds an upstream column or table, add it to the
importer in the same change.

Upstream #522 (registration remarks on visit check-in) was ported **ahead of its upstream merge**
(PR head `b5f3d12`, migration 0043): when it merges, do not redo it. Visits have a nullable
`RegistrationRemarks` (`Domain/Visit.cs`; trimmed, blank stored as null, at most 2000 characters in
the API, which upstream does not cap; the column is unbounded `text`). It is accepted on
`POST /patients` (stored on the visit that registration opens) and `POST /visits` (returning
patient, and the scan-face "link existing patient" flow, which also uses `POST /visits`), and
returned as `registrationRemarks` by `GET /visits`, `GET /visits/{id}`, `POST /visits`,
`PATCH /visits/{id}`, `GET /patients/{id}/visits`, `GET /patient-consult` and `GET /patient-records`
(and by the `POST /patients` response). A resent create with the same client id returns the stored
record and never alters its remarks. No update endpoint takes it: `PATCH /visits/{id}` leaves it
alone (upstream's `visitsRouter.update` does accept it, but nothing in upstream's UI uses it; the
owner chose not to add one). Migration `VisitRegistrationRemarks`. The importer reads
`visits.registration_remarks` (database source; optional, a 0042 database still imports with a
note) and the field from `visitsRouter.list` (tRPC), and never overwrites remarks already in SaBai.

Reviewed through `3bc8948`.

## Upstream `main` after `dev` (Dec 7, 2026)

Upstream now merges `dev` into `main` and also commits to `main` directly, so the sync follows `main`
(`d1415de`). Ported: #521 (Snellen guide records 6/n-i; the Nuxt chart now has upstream's 10 lines and
fixed E directions), #518 (mouth photo: take a photo or upload an image, in both frontends; Nuxt had no
mouth photo at all), #512 (identification number optional on patient forms), #511 (medicine strength
shown beside the name on the stock page), #510 (medicines in the order picker are alphabetical),
the taller consult notes field, and #522 (registration remarks, merged upstream identical to the PR
head that was ported earlier). #517 (dental referral placeholders) was already present.

Fixed while doing this: neither `SaBai.Web` (before) nor the Nuxt dental form sent `imageFileId` on save,
and `PUT /visits/{id}/dental` replaces the record, so saving a dental record cleared a mouth photo
set elsewhere. Both now round-trip it. A Nuxt dental save that was queued *before* this change still
lacks the id and will clear the photo when it replays.

Reviewed through `d1415de`. Later upstream merges are for the next run.

## After `d1415de` (upstream `main` through `2c79029`)

Ported (do not redo): #519 (age and gender on the patient overview; the referral Get response, and the
booth/party/money/run updates that return it, now carry `PatientGender`, so the referral overview shows
a Gender row), #523 and #525 (Snellen guide: ±i grading, tap the E's instead of radios; both
frontends), #524 (clinical flags: hypotension, fever above 37.5, CDC 3rd-percentile low height and
weight, registration screening of scoliosis and pallor; both frontends, using the existing .NET reads).

Behaviour changes that follow upstream and are worth a second look: in Nuxt, hypotension is now flagged
at all ages (it used to be adults only), the fever threshold went from 38 to above 37.5, and the
boundary 90/60 now counts as low. In `SaBai.Web`, scoliosis is free text here, so
`formatScoliosisFlag` treats "abnormal" and any text that is not a plain negative as a flag.

**Decision (owner, Dec 2026): doctors can see everything.** #526 is done: dental referrals are referrals now (see the dental
referrals section), so they are in `GET /referrals` and on the referrals pages of both frontends with a Dental badge. #524's puberty
screening flag needed `GET /vitals/{id}/puberty`, which was limited to the nurse roles (a doctor got 403 on the consult page). The
owner's answer was wider than that endpoint: the Doctor role may read all clinical and operational data. Every read endpoint of
nurse, dental, optometry, pharmacy and patient-navigation data (puberty, vitals, child vitals, eyesight, glasses, vision, dental
with attachments and dental referrals, medication ingredients, brands, stock and history, pharmacy orders and allocation options,
referral partners, PN ledger, tags) now allows Doctor (`StaffRoles.NurseRead`, `DentalRead`, `OptometryRead`, `PharmacyRead`,
`PatientNavigationRead`); writes are unchanged. Administrative reads stay closed to doctors: the audit log, `/auth/roles`,
`/auth/users`, `/faces/reindex` and the deleted-patients list. `SaBai.Web`'s clinical flags panel now reads puberty too (gender-appropriate
rows, Yes is not an abnormal flag). No API contract changed, so the SDK needs no regeneration.

Also fixed: `SaBai.Web`'s village-codes page test failed about two runs in three, on `main` too (it
typed into the "new village code" dialog before it had opened). It now waits for the dialog, the same fix
upstream made. `SaBai.Web`'s tests are not run by CI.

## After `2c79029` (upstream `main` through `225e3341`)

- #529 (retry options when the face search fails): both frontends now offer "Try again" on the error state
  of the face-match screen. Link existing patient and Register new patient were already there in both, so
  upstream's duplicate buttons were not added.
- #528 (registration fields on the edit patient form), owner said yes: `PATCH /patients/{id}` takes
  registration remarks, scoliosis, pallor and the gendered puberty answers, written to the patient's
  earliest visit (409 when the patient has no visit); `GET /patients/{id}` returns them. Both
  frontends' edit forms show remarks for everyone and the vitals-side fields for patients under 18. The
  edit forms send only the fields that changed, so a demographics-only edit never needs a visit.

## After `225e3341` (upstream `main` through `7de0f019`)

- #530 (Snellen 6/9-3, tap a chart row to pick it): both frontends. The API already accepted 6/9-3; only its
  validation message changed.
- #527 (HM/NLP alerts, guide copy): both frontends. The visit summary shows a red alert for NLP and HM per eye,
  a CF reading ends the eye without a pinhole step, and a reassessment that blanks a pinhole sends `""` so the
  API clears it. Upstream's after-glasses checks wait on #532.
- #533 (age and sex on the consult header): both frontends.
- #534 (patient name with ID everywhere): both frontends, using the API's `displayId` (village code included)
  rather than upstream's padded number. The referral PDF's Name field now reads "Name (ID)" too.
- #535 (version label in the sidebar): both frontends. SaBai.Web reads `APP_VERSION`, `APP_GIT_SHA`,
  `APP_GIT_REF` (else `GITHUB_SHA`/`GITHUB_REF_NAME`, else git) at build time; the Dockerfiles take them as
  build args because `.git` is not in the build context. Shows "dev" when none resolve.
- #538 (previous consults list their prescriptions and referrals): both frontends. `GET /orders` gained an
  optional `visitId` filter so the consult page fetches only that visit's orders.
- #536 (allow duplicate identification numbers): not applicable; the API never rejected duplicates.
- #532 (guided Snellen after glasses fitting), owner said yes: eyesight has `Left/RightEyeDegreeAfterGlasses`
  (validated like acuity; blank clears on PATCH), imported from upstream's after-glasses columns (migration
  0044, optional: an older database imports without them, noted) and written back by the legacy sync. Both
  frontends have the after-glasses fields and a guided test that fills only them and skips the pinhole step;
  the visit summary shows them and its HM/NLP alert checks them. Nuxt's Snellen setup text now says 3 metres.

## After `7de0f019` (upstream `main` through `30da2ecf`)

- #539 (daily brushing frequency, migration 0045): `BrushingFrequency` is MoreThanTwiceADay, OnceADay,
  LessThanOnceADay, Never. The old values stay in the enum only so older clients (queued offline forms) are
  accepted; they are stored as the daily option upstream's migration moved them to (3+ → more than twice,
  once and twice → once a day, occasionally → less than once a day). The importer reads both label sets.
  Later, SaBai added back its own TwiceADay (not upstream's): the old "twice" now maps to it, and it is
  written upstream as "once a day".
- #545 and #537 (low-vision checks, migration 0047): per acuity reading, counting fingers / hand movement /
  light as yes/no/unchecked, with upstream's rules (answers set the code; 6/60 and 6/120 keep their reading).
  Stored as 12 boolean columns (owner rule: no jsonb), exposed as `lowVisionResults`; importer and legacy
  sync convert from and to upstream's jsonb. Both frontends.
- #543 (dental referrals in the shared workflow, migration 0046): upstream now has a `referrals` row per
  dental referral (`dental_id`), made by a trigger from the dental columns, which refuses to un-refer. The
  importer takes the reason from the dental row (the row says "Dental"), drops the trigger's made-up summary,
  and on a database imported before 0046 updates the column-made referral instead of duplicating it. The
  sync writer leaves issued referrals' columns alone, writes the workflow onto upstream's row, and removes
  that row before deleting a dental record.
- #542 (dental referral PDFs): already covered by SaBai's referral PDF. #541 (patient photo heading on
  station screens) and #540 (dental referral layout): both frontends.
- Importer fixes from the owner's import run: blank diagnosis details import as `NIL`.

## After `30da2ecf` (upstream `main` through `3531dc18`)

- #546 (redirect every request to projectsabai.app): not ported. It retires upstream's own deployment by sending
  its traffic to the canonical domain; SaBai serves that site itself, so a redirect here would point at itself.
  Its test fix (relative dates in upstream's referral run schema tests) has no counterpart: SaBai.Web's run-date
  tests pass a fixed clock.

## Dental referrals and registration fields (owner decisions, Dec 2026)

**Dental referrals are stored as referrals (Kind = Dental) together with all other referrals, never as columns on the dental consult; upstream stores them as dental columns, so the importer and the sync writer translate between the two.**

This resolves the open decision on #526 (dental referrals on the referrals page): the referral list now includes them.

- Model (`Domain/Consults.cs`, migration `DentalReferralsAsReferrals`): `Referral.Kind` (`Medical` default, `Dental`), a required
  `VisitId` (every read takes patient, village and visit from `Referral.Visit`, never from the consult), `ConsultId` nullable and a new
  nullable `DentalConsultId`. Exactly one of the two parents is set and it matches the kind: the create endpoint enforces it and the
  check constraint `ck_referrals_kind_parent` backs it. Two optional fields work for any kind: `Priority` (`ReferralPriority`:
  `Urgent`, `Early`, `Routine`, the old `DentalReferralPriority`) and `RecommendedFacility` (255). `ReferredFor` (now free text for
  both kinds) and `ReferralNotes` stay. The four referral columns of `DentalConsult` (`ReferredFor`, `ReferralPriority`,
  `ReferralNotes`, `RecommendedFacility`) are gone from the entity, `GET/PUT /visits/{id}/dental` and the validator; the migration
  drops them without copying (the owner said the data is re-imported from upstream). Existing referrals become Medical and get the visit
  of their consult.
- Doctor: a dental consult records no dentist user (its operators are free text), so `DoctorId` and `DoctorNickname` are null on a dental referral,
  as is `ConsultId`; `ConsultDate` is when the dental consult was recorded (the visit date for old records). Reads still use those names.
- API: `POST /referrals` takes `consultId` (Medical) or `dentalConsultId` (Dental), exactly one, plus `referredFor`, `referralNotes`,
  `referralSummary`, `referralRunId`, `priority`, `recommendedFacility`. Every referral read returns `kind`, `visitId`, `consultId?`,
  `dentalConsultId?`, `priority`, `recommendedFacility`. `GET /visits/{visitId}/dental/referrals` lists a dental consult's referrals and
  `PATCH /referrals/{id}/details` replaces `referredFor`, `referralNotes`, `priority` and `recommendedFacility` (any kind).
- Roles: medical referrals keep `ReferralWork` (Admin, Member, Pn, Doctor). Dental staff (`DentalWork`: Admin, Member, Dentist) create and
  edit dental referrals and read them with `GET /referrals/{id}` and the PDF; a dentist cannot touch a medical referral or the
  referral list. The referral pages (`ReferralWork`) read dental referrals and use the booth, party, money, run, state and outcome
  endpoints on them as on any other.
- The referral PDF of a dental referral has no doctor consultation: it prints the dental consult's date, chief complaint, diagnoses
  and remarks under "Dental consultation". FHIR: every referral of a visit, medical or dental, is a `ServiceRequest` of that
  encounter. Deleting a visit that has referrals is refused with 409.
- Sync (`SaBai.API/Sync`): upstream has no dental referral table, so a Dental-kind referral is written onto the referral columns of its
  `dental` row (a change to it, even a delete, queues the dental row) and never to `referrals`. The oldest referral of the consult fills
  the columns; its text becomes upstream's `dental_referral_reason` when it is one of the labels (`restorative`, `extraction`, `perio`,
  `other`, `not referred`), `Dental referral` means no reason, anything else is `other` with the text put in front of the notes;
  further referrals are appended to the notes as `Also referred for: ...` (notes are cut to 255). State, outcome, run, booth, party and
  money of a dental referral have no upstream column and stay in SaBai. Medical referrals are written as before.
- Importer: `dental.referred_for/referral_priority/referral_notes/recommended_facility` become a Dental-kind referral with the id
  `DeterministicIds.DentalReferral(dentalId)`, linked to the imported dental consult and its visit, only when there is a reason other
  than `not referred`, notes or a facility (a priority alone makes none). A re-run updates only reason, notes, priority and
  facility, never its state or anything staff did with it. Both sources.
  Upstream `referrals` rows with a consult stay Medical with the visit of their consult. **Owner decision (Dec 2026):** an upstream
  `referrals` row without a `consult_id` is a dental referral. The importer finds its dental consult through a `referrals` column linking
  it to `dental` (foreign key, else `dental_id`) or else to `visits`, imports it as Dental-kind, and then skips the dental row's own
  column referral (its priority and facility go on the first such referral). A row nothing links fails with a reason instead of stopping
  the import (it used to stop the whole run with "Column 'consult_id' is null"). Not done: the sync writer still writes dental referrals
  onto the `dental` columns only, never as `referrals` rows.

Upstream #528 (registration fields on the edit patient form) is decided and ported in the API: `PATCH /patients/{id}` takes
`registrationRemarks`, `scoliosis`, `pallor`, `voiceChange(Age)`, `pubarche(Age)`, `menarche(Age)` and `thelarche(Age)` and upserts them on the
patient's **earliest visit** (remarks on the visit, scoliosis and pallor on the child vitals of its vitals, puberty on its puberty
assessment; missing vitals, child vitals and puberty rows are created). Omitted fields stay as they are, blank text clears. The patient
needs a visit (409 otherwise). Like upstream, scoliosis, pallor and puberty are only kept for a patient under 18 by the date of birth the
patient has after the update (an adult's are ignored), and only the milestones of the patient's gender are accepted (male: voice change, pubarche;
female: menarche, thelarche); an age needs its milestone to be true, and an answer of the other gender is cleared when puberty is
written. The existing DOB rules are unchanged. Everything goes through one `SaveChanges`, so the edit is all or nothing and
`If-Unmodified-Since` covers the visit and its records too. `GET /patients/{id}` and the patch response return the same fields. The
frontends are not changed yet.

EF migration `DentalReferralsAsReferrals`: generated as described above, the snapshot kept in its old format with the new entries applied by
hand, and `dotnet ef migrations has-pending-model-changes` reports none.

## Legacy data sync audit (Dec 2026)

Field-level audit of `SaBai.API/Sync` against upstream `main` (`225e3341`, migration 0043); the table and every skipped or lossy
case are in `SaBai.API/Sync/README.md`. Gaps closed: `visits.registration_remarks` (0043); dispensed orders were written as
`DISPENSED`, which upstream's `order_status` does not have (now `APPROVED`); order reservations (upstream reserves whole stock rows by
status, SaBai a quantity: each allocation is now a `reserved`/`dispensed` row, the batch row carries what is left); upstream's
stock-change trigger refuses a write without `app.current_user_id`, so every stock write failed on a real upstream (the writer sets the
acting staff member, or bypasses the trigger when there is none); broadcast sender (`created_by`); a visit delete with a dental record.
Skipped on purpose: patient soft delete (no upstream column), staff renames, fields with no upstream column. When a port adds a SaBai
field or table that upstream has, add it to the writer and the audit table in the same change.

## Registration-time child assessment (Dec 2026)

Owner decision, reversing the earlier "not port" of #415 (puberty at registration): the child health assessment and puberty
are recorded on the register-patient form, not the vitals form, and urinalysis is hidden from the vitals form (a saved urine
test is still loaded and kept). Urinalysis is also gone from the consult visit summary and the vitals search keywords, in both
frontends. Frontend only, no API change. Nuxt: the register form shows the full child health assessment
(under 18) and puberty (8 to 17, once a gender is chosen); when anything is answered the registration opens an empty vitals
record and the child vitals and puberty records are created on it (queued behind the registration offline). SaBai.Web: the
register page shows the registration child fields (scoliosis, pallor, gendered puberty) and sends them with
`PATCH /patients/{id}` after the registration. Either way the first visit then has a vitals row, which the journey reads as
vitals done.
