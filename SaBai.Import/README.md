# SaBai.Import

`sabai-import` backfills a SaBai database from the reference implementation,
[NUS-Project-SaBai/project-sabai](https://github.com/NUS-Project-SaBai/project-sabai)
(Next.js + tRPC + Drizzle/Supabase), from one of two sources:

- **a running deployment** (`--upstream-url`), read **only** through upstream's tRPC *query*
  procedures over HTTP GET; or
- **upstream's Postgres database** (`--upstream-db`), e.g. the Supabase project or a restore of its
  `pg_dump`, read **only** in read-only transactions. This source also reads what upstream's
  queries do not expose: staff names beyond the users router, child vitals, soft-deleted files,
  counts of the data that cannot be imported. See [Database source](#database-source).

It then copies patient photos from Cloudinary, enrols faces in SaBai's face search (Qdrant), and
copies patient files from upstream's S3.

**The importer never changes anything upstream.** (Ongoing changes made in SaBai are sent back by the separate, optional write-back in `SaBai.API/Sync`; see its README.) See [Read-only guarantees](#read-only-guarantees) and
[Database source](#database-source).

It writes into SaBai through the API's own code (`SaBai.API` is referenced, not copied): EF Core
entities and `AppDbContext` (with the API's audit interceptor), the RustFS client, `FaceAnalyzer`
and `FaceStore`. Imported rows look like rows created through the API.

## Usage

```sh
# Either the upstream site...
export SABAI_IMPORT_UPSTREAM_URL=https://sabai.example.org     # the upstream site
export SABAI_IMPORT_UPSTREAM_COOKIE='sb-abcd-auth-token=base64-...'  # see "Upstream credential"
# ...or its database (see "Database source")
export SABAI_IMPORT_UPSTREAM_DB='Host=db.abcd.supabase.co;Database=postgres;Username=postgres;Password=...;SSL Mode=Require'
export SABAI_IMPORT_UPSTREAM_FILES_S3='Endpoint=https://s3.ap-southeast-1.amazonaws.com;AccessKey=...;SecretKey=...;Bucket=...;Region=ap-southeast-1'
export SABAI_IMPORT_CLOUDINARY_URL_PREFIX=https://res.cloudinary.com/<cloud-name>

# Target: the same settings the API uses
export ConnectionStrings__sabai='Host=...;Database=sabai;Username=...;Password=...'
export ConnectionStrings__fs-sabai='Endpoint=http://rustfs:9000;AccessKey=...;SecretKey=...;Bucket=sabai'
export ConnectionStrings__qdrant='Endpoint=http://qdrant:6334;Key=...'

dotnet run --project SaBai.Import -- data --dry-run   # fetch + map + check, write nothing
dotnet run --project SaBai.Import -- data             # phase 1: records
dotnet run --project SaBai.Import -- media            # phase 2: photos, faces, files
dotnet run --project SaBai.Import -- all              # both
```

| Option | Meaning |
| --- | --- |
| `--upstream-url <url>` | Upstream site (or `SABAI_IMPORT_UPSTREAM_URL`). |
| `--upstream-db <conn>` | Upstream's Postgres database instead of the site (or `SABAI_IMPORT_UPSTREAM_DB`; prefer the variable, arguments are visible to other local users). Give one of `--upstream-url` / `--upstream-db`. |
| `--upstream-files-s3 <conn>` | With `--upstream-db`, `media`: upstream's files bucket, `Endpoint=...;AccessKey=...;SecretKey=...;Bucket=...[;Region=...]` (or `SABAI_IMPORT_UPSTREAM_FILES_S3`). Without it, files are skipped. |
| `--cookie-file <path>` | Read the cookie from a file instead of `SABAI_IMPORT_UPSTREAM_COOKIE`. The file is re-read when the session nears expiry, so a long run can be kept going by pasting a fresh cookie into it. |
| `--min-token-minutes <n>` | Stop once the session has less than *n* minutes left (default 5, minimum 3). |
| `--concurrency <n>` | Upstream/media requests in flight at once (default 4). |
| `--retries <n>` | Attempts per GET on network errors, HTTP 5xx or 429, with exponential backoff (default 4). |
| `--dry-run` | Fetch everything, map and check it against the SaBai database, write nothing. In `media` it downloads and validates photos and files but stores nothing. |
| `--verbose` | Also log every SQL statement sent to SaBai and how long it took (parameter values are not logged). |
| `--assume-face-consent <enrolled\|all>` | `media`: record a biometric consent for patients upstream had enrolled in face search (`enrolled`) or for every imported patient with a photo (`all`); see [Faces and consent](#faces-and-consent). |
| `--skip-faces` | `media`: store photos but do not enrol faces; see [When Qdrant is not reachable](#when-qdrant-is-not-reachable). |
| `--skip-files` | `media`: do not copy patient files. |
| `--cloudinary-url-prefix <p>` | `media`: build photo URLs as `<p>/<patientImagePublicId>` instead of using upstream's `patientImageUrl` (or `SABAI_IMPORT_CLOUDINARY_URL_PREFIX`). With `--upstream-url`, only needed if upstream's `CLOUDINARY_URL_PREFIX` is wrong. With `--upstream-db` it is required for photos and faces: the database has only the public id, so give upstream's `CLOUDINARY_URL_PREFIX` value. |
| `--ConnectionStrings:sabai=...` etc. | Any .NET configuration key, as for the API. |

The database must already be migrated (start the SaBai API once); the tool does not migrate.
Secrets (cookie, connection strings) are never printed. Run it while the SaBai API is idle,
ideally before the clinic starts using SaBai.

Each phase prints a table per entity: **fetched / created / updated / skipped / failed**, then
notes (judgment calls applied, such as renumbered patients) and every failure with its upstream id.
Exit code: 0 all good, 2 some rows failed (the rest were imported), 1 stopped (credential,
read-only guard, upstream or upstream-database error), 64 bad arguments.

While it runs, the data phase prints one line per stage when it starts (`patients: 2651`), a
progress line every few seconds on long stages (`patients: 1000/2651 after 4.0s, about 6.6s
left`) and what the stage did when it ends. At the start it prints which SaBai database it writes
to and how long one round trip to it takes.

The data phase is written to stay off the network: per 1000 rows it runs one query for the rows
already in SaBai and one save (a few batched statements), so a whole clinic's data is a few
dozen statements rather than one or two per row, which matters against a remote database. When a save fails, the chunk is
retried in halves until the offending row is on its own; that row is reported and the rest saved.

### Re-running

Both phases are idempotent and resumable. Every imported row's id is derived from its upstream
table and id (`Importing/DeterministicIds.cs`), so a second run finds its rows: unchanged ones are *skipped*, changed ones *updated*, nothing is duplicated, and
foreign keys are computed without a mapping table. The media phase skips patients whose photo /
face / file is already there. A failed row is reported and the run continues; its children are
reported as failed too ("its visit 123 was not imported"). Fix and re-run.

The derived ids have SaBai's UUIDv7 layout, because many SaBai lists order by id as creation order
(broadcast paging with `since`, the audit log, tie-breaks). Their 48-bit timestamp is
2020-01-01T00:00:00Z plus the upstream serial id in milliseconds, and the remaining bits come from
SHA-256 of `table:id`. So imported rows keep upstream's creation order among themselves and sort
before everything created in SaBai; nothing upstream can edit (dates, names) goes into an id, so
an id never changes between runs. Tables keyed by UUID upstream (referral partners, users) use the
epoch itself as timestamp.

## Upstream credential

Upstream authenticates tRPC calls with Supabase Auth session **cookies**
(`src/server/context.ts`: `createServerClient` from `@supabase/ssr` reads the request cookies and
calls `supabase.auth.getUser()`; `src/server/trpc.ts`: `protectedProcedure` requires that user and a
linked `public.users` row). Signing in creates a session on Supabase, so the tool never signs in,
refreshes or signs out. The operator gives it a session they already have:

1. Sign in to the upstream site in a browser with an account linked to a `users` row (any role:
   every query used here is a plain `protectedProcedure`).
2. Open devtools → Application/Storage → Cookies → the upstream site, or copy the `Cookie` request
   header of any `/api/trpc/...` request in the Network tab.
3. Take every cookie named `sb-<project-ref>-auth-token` (large sessions are split into
   `sb-<ref>-auth-token.0`, `.1`, ...; take all parts) and put them, as `name=value; name=value`, in
   `SABAI_IMPORT_UPSTREAM_COOKIE` or in a file passed with `--cookie-file`. A whole copied `Cookie:`
   header is also accepted. Treat it like a password.

**Why the expiry check.** Upstream's server refreshes a session whose access token expires within
90 seconds (`@supabase/auth-js` `EXPIRY_MARGIN_MS`, used by both `src/proxy.ts` and
`src/server/context.ts`). A refresh rotates the session on Supabase, which is a write. The tool
therefore reads `expires_at` from the cookie, or falls back to the access token's JWT `exp` claim
(some browser cookies omit `expires_at`), and refuses to send any request once fewer than
`--min-token-minutes` (default 5) remain. It refuses a cookie if neither expiry is readable.
Supabase access tokens last 1 hour by default. If a run stops for this reason, reload the upstream
app in the browser (the browser refreshes its own session), copy the cookie again and re-run, or
paste it into the `--cookie-file` while the run is going.

## Database source

`--upstream-db` reads upstream's Postgres database directly instead of the tRPC API: no browser
session, no cookie expiry, one consistent snapshot, and the tables upstream's queries leave out.
The tables and columns are those of upstream's Drizzle schema as `pg_dump`ed from a Supabase
project (`SaBai.Tests/Import/Fixtures/upstream-database-schema.sql` is that dump, reduced to what
loads on plain Postgres). Table names are unqualified: if the tables are not in `public` (e.g. a
dump restored into another schema), add `Search Path=<schema>` to the connection string.

**Connecting.** On Supabase use the project's direct connection or its session pooler, as the
`postgres` role (the tables' owner), with `SSL Mode=Require`. The login must see every row:
upstream enables row-level security on `consults` without any policy, so any other role reads
*zero* consults. The tool checks this before reading and stops with an explanation instead of
importing silently incomplete data (connect as the owner, or as a role with `BYPASSRLS`). It
also stops if a table it needs is missing.

**Read-only.** Every query runs in a `REPEATABLE READ` transaction opened with
`SET TRANSACTION READ ONLY` (and checked with `SHOW transaction_read_only` before anything is
read), which is rolled back at the end, so Postgres itself refuses any write (a refused write
stops the run as a read-only violation). The SQL is the constants in
`Upstream/DatabaseUpstreamSource.cs` (`Sql`): SELECTs only, no string building; the only
parameters are table names and `table.column` names passed to `to_regclass` / `information_schema`. Of
`users`, the placeholder staff accounts use only `id` and `name`; `team`, `year`, `role`, `remarks` and
whether `auth_user_id` is set are read only to count them in the run's notes (nothing else of a user is read).
Still, prefer a read replica or a restored dump when you can. Files are read with S3
`GetObject` only; use keys that can only read that bucket. `SaBai.Tests/Import/DatabaseSourceImportTests.cs`
checks that a write inside the source's transaction is refused.

**Differences from the tRPC source:**

| | Database source |
| --- | --- |
| Staff placeholders | Named after upstream's `users.name` (still placeholders that cannot sign in). The tRPC source gets the names from `usersRouter.list`. |
| `child_vitals` | Imported as `ChildVitals` of the vitals record. |
| `dental` + `dental_diagnosis` | The tRPC source reads them per visit through `dentalRouter.getByVisitId`; both import them as `DentalConsult` (see below). |
| `medication_stock` | All rows, including quantity 0: a batch imported earlier is brought down to 0; an empty row not imported yet (a split parent) is not created (noted). |
| Upstream version | The database must be at upstream migration 0042 or newer (referral booth/party/money, runs, partners, summary, dental referral and mouth photo, attachments). An older one is refused with the list of missing columns instead of being imported without them. |
| Timestamps | `timestamp without time zone` columns are taken as UTC, as upstream's Drizzle client does. |
| Photos | Need `--cloudinary-url-prefix` (only the public id is stored). |
| Files | Need `--upstream-files-s3`; read by `s3_key`. Soft-deleted files (`is_deleted`) are imported too, flagged `IsDeleted` (SaBai hides them like upstream did); the tRPC source never sees them. |

**Dental.** SaBai keeps one dental consult per visit; upstream's `dental.visit_id` is unique since
its migration 0036 (the importer still keeps only the latest row per visit, by `created_at`, then id,
if a database without the constraint has several, and notes the others); a row without a visit is
reported as failed. Enum labels map one to one (`'3+ times'` → three or more, `'not assessed'`,
`'non-cavitated'`, ...); upstream's yes/no findings (facial swelling, calculus, missing/fractured
teeth, mucosal lesions) become absent/present; `done`/`not done` treatments become done = true/false
with the operator and tooth numbers. The dental referral (`referred_for`, `referral_priority`,
`referral_notes`, `recommended_facility`) maps one to one (`'not referred'` → not referred).
Upstream records no treatment dates, so those stay empty. `dental_diagnosis` descriptions become the
consult's diagnoses, in id order. `dental.created_at` becomes `RecordedAt`. The **mouth photo**
(`dental.mouth_photo_file_id`) and the **attachments** (`dental_attachments`) are files: the media
phase copies them with the patient's files (below), then sets `ImageFileId` and creates the
`DentalAttachment` rows; see [Dental files](#dental-files). `dental.image` (a legacy text column) is
not imported; the run counts the rows that have it.

Still not imported from the database: `orders` / `order_items` (pending orders would have to be
re-allocated against SaBai's reservation model; see Pharmacy) and `stock_changes` (SaBai writes
its own creation log rows for imported batches). The run counts those rows in its notes, so the
loss is visible. See [Unmapped upstream data](#unmapped-upstream-data).

## Read-only guarantees

Enforced in code, not by convention:

1. **One upstream client.** `Upstream/UpstreamClient.cs` is the only code that talks to the
   upstream host. `Upstream/MediaDownloader.cs` (Cloudinary, S3) refuses the upstream host.
2. **Allowlist of queries.** The client only builds requests for the procedures below; anything
   else throws before a request exists. Each was checked in upstream's router source
   (`dev` at `3bc8948`) to be `protectedProcedure...query(...)` whose resolver only runs SELECTs:

   | Procedure | Input | Used for |
   | --- | --- | --- |
   | `villageCodesRouter.list` | `{ includeHidden: true }` | village codes (hidden ones too) |
   | `patientsRouter.list` | — | patients, photo URLs, Rekognition face id |
   | `visitsRouter.list` | — | visits |
   | `vitalsRouter.getByVisitId` | `{ visitId }` per visit | vitals |
   | `pubertyRouter.getByVitalId` | `{ vitalId }` per vitals | puberty |
   | `eyesightRouter.getByVisitId` | `{ visitId }` per visit | eyesight |
   | `consultsRouter.getByVisitId` | `{ visitId }` per visit | consults with their diagnoses |
   | `referralRouter.list` | — | referrals, with booth, party and money fields, partner and run ids |
   | `referralPartnersRouter.list` | — | referral partners |
   | `medicationActiveIngredientsRouter.list` | — | active ingredients |
   | `medicationBrandRouter.list` | — | brands |
   | `medicationStockRouter.list` | — | stock (rows with quantity ≠ 0) |
   | `broadcastsRouter.list` | `{ since: 0 }` | every broadcast (without `since` it caps at 200) |
   | `filesRouter.listByPatientId` | `{ patientId }` per patient (media) | patient files |
   | `filesRouter.listByVisitId` | `{ visitId }` per visit | dental attachments |
   | `dentalRouter.getByVisitId` | `{ visitId }` per visit | dental consult, with diagnoses and the mouth photo's file id |
   | `referralRunsRouter.list` | — | referral runs (bus runs) |
   | `usersRouter.list` | — | staff names for the placeholder accounts (and `team`, counted only) |

   `filesRouter.listByPatientId`, `listByVisitId` and `dentalRouter.getByVisitId` also create presigned S3 GET links: that is a signature computed
   locally by the AWS SDK (`getSignedUrl`), with no AWS call and nothing stored. No query was
   excluded for side effects; unused queries (`getById`s, `visitsRouter.hasRecentVisit`,
   `listWithLatestVisit`, ...) are simply not on the list. `patientsRouter.searchPatientsByPicture`
   is a *mutation* (and calls Rekognition) and is never called.

   Not every deployment has every route (older ones lack `referralPartnersRouter.list`). When
   upstream answers `404 NOT_FOUND` with `No procedure found on path ...`, the client treats that
   route as empty, logs it once and does not request it again in the run, and the run's notes say
   which data that cost (`tRPC source: this upstream has no ... route`). Any other error still stops the read.
3. **GET-only HTTP handler.** Every outside request goes through `ReadOnlyGuardHandler`, which
   throws for any method other than GET (and for a GET with a body), whatever the host. Redirects
   are not followed (a redirect to `/login` is reported as a rejected credential). Retries happen
   only inside these GETs.
4. **Server side.** tRPC v11 itself never runs a mutation for a GET (`resolveResponse.ts`:
   `mutation: ['POST']`), and upstream does not enable method override.
5. **No other access.** The tool never connects to upstream's Postgres/Supabase, never uses its
   service keys, never calls Cloudinary's Admin/Upload API or S3 APIs: only GETs of Cloudinary
   delivery URLs and presigned S3 links, without credentials. Photo delivery URLs need no signing:
   upstream uploads with the default `upload` type (`src/server/utils/cloudinary.ts`) and stores
   `image/upload/v<version>/<public_id>`; `patientImageUrl` is `${CLOUDINARY_URL_PREFIX}/<that>`.

Tests: `SaBai.Tests/Import/ReadOnlyGuardTests.cs` (non-GET refused, non-allowlisted procedures
refused with zero requests sent), `UpstreamCredentialTests.cs` (expiring session never sent), and
the integration test checks that the fake upstream saw only allowlisted GETs.

**Wire format** (checked against `@trpc/server` 11.18.0, the version in upstream's lockfile): a
non-batched GET `/api/trpc/<procedure>?input=<url-encoded JSON>`. Upstream configures the
`superjson` transformer, so the input is `{"json": <input>}` and results arrive as
`{"result":{"data":{"json": <value>, "meta": {...}}}}`; errors as
`{"error":{"json":{"message","code","data":{"code","httpStatus"}}}}`. Dates are ISO strings in
`json`; Postgres `numeric` columns are strings. Batching is not needed.

## Mapping

| Upstream table | Procedure | SaBai entity | Notes |
| --- | --- | --- | --- |
| `village_codes` | `villageCodesRouter.list` | `VillageCode` | If a village with the same code already exists here (made by hand), upstream rows are linked to it and it is left unchanged (noted). |
| `patients` | `patientsRouter.list` | `Patient` | `Number` = upstream id (see below). `VillageCodeId` = village of the latest upstream visit (what upstream shows beside the id). `CreatedAt` = first visit date. `ToGetReport` = false. Blank id/contact numbers become null, as in the API. |
| `visits` | `visitsRouter.list` | `Visit` | Status `started` (upstream has no visit status). |
| `vitals` | `vitalsRouter.getByVisitId` | `Vitals` | `RecordedAt` = visit date (upstream does not record it). |
| `puberty` | `pubertyRouter.getByVitalId` | `PubertyAssessment` | |
| `eyesight` | `eyesightRouter.getByVisitId` | `Eyesight` | `RecordedAt` = visit date. |
| `consults` | `consultsRouter.getByVisitId` | `Consult` | `DoctorId` → placeholder staff account (see Users). Upstream keeps referrals in their own table, so `Consult.ReferredFor/ReferralNotes` stay null. `ReferralSummary` = the summary of the consult's first referral (lowest id) that has one (upstream has it on the referrals only; SaBai keeps it on both and keeps them in step). |
| `diagnosis` | (inside consults) | `Diagnosis` | Category by name; unknown text → `Others` with `(category: <text>)` appended to the details. |
| `referrals` | `referralRouter.list` | `Referral` | Every column; see [Referrals](#referrals). |
| `referral_runs` | `referralRunsRouter.list` | `ReferralRun` | Date, time, accepting flag, `CreatedAt`; past dates are kept (only the API refuses them). If a run already exists here at the same date and time, referrals are linked to it and it is left unchanged (noted), as with villages. |
| `referral_partners` | `referralPartnersRouter.list` | `ReferralPartner` | |
| `dental` (+ `dental_diagnosis`) | `dentalRouter.getByVisitId` per visit (database source: table) | `DentalConsult` | See Dental below. |
| `dental` mouth photo, `dental_attachments` (media) | `dentalRouter.getByVisitId`, `filesRouter.listByVisitId` | `DentalConsult.ImageFileId`, `DentalAttachment` | See [Dental files](#dental-files). |
| `medication_active_ingredients` | `medicationActiveIngredientsRouter.list` | `MedicationActiveIngredient` | |
| `medication_brands` | `medicationBrandRouter.list` | `MedicationBrand` | |
| `medication_stock` | `medicationStockRouter.list` | `MedicationStock` | See Pharmacy. |
| `broadcasts` | `broadcastsRouter.list` | `Broadcast` | `CreatedBy` (an email here) = upstream sender name. |
| `users` | `usersRouter.list` (names); ids via consults, broadcasts and referrals | `StaffUser` placeholders | See Users. |
| `files` | `filesRouter.listByPatientId` (media) | `StoredFile` + RustFS object | Bytes downloaded from the presigned link, type checked from the bytes as `POST /files` does, stored as `<id>.<ext>`. |
| patient photo (Cloudinary) | `patientsRouter.list` → `patientImageUrl` (media) | `Patient.PhotoStoredFileName` + RustFS object | Checked like `PUT /patients/{id}/photo` (JPEG/PNG by bytes, ≤ 10 MB, decodes); key `patients/<patientId>/<derived id>.<ext>`. |
| Rekognition face | (photo, media) | Qdrant face + `Patient.LatestFaceId` | Embedded by `FaceAnalyzer` from the photo, as `POST /patients/{id}/faces`; Rekognition data itself cannot be moved. |

### Referrals

All `referrals` columns are imported (upstream migrations 0032, 0035, 0040):

| Upstream | SaBai `Referral` | Notes |
| --- | --- | --- |
| `referred_for`, `referral_notes`, `created_at` | `ReferredFor`, `ReferralNotes`, `CreatedAt` | |
| `referral_summary` | `ReferralSummary` | Trimmed, blank = null (as the API stores it); also copied to the consult (see mapping). |
| `referral_state` | `ReferralState` | By name: `New`, `Seen`, `Completed` (all upstream has since its migration 0034) and, for an older upstream, `Outgoing`, `CompletedSuccess`, `CompletedFailure`, `None`. SaBai's enum still has every one of them, so nothing is merged and the import fails a row only for a value it has never heard of. |
| `referral_outcome` | `ReferralOutcome` **and** `ReferralPartyResults` | Upstream has one outcome column. Before #423 it was typed on the referral's page (SaBai: the page's "Referral Outcome"), since #423 in the party section (SaBai: "Referral party results"). The column cannot say which a row was written for, so both SaBai fields get the text and every screen shows it. Editing one in SaBai does not change the other. |
| `referred_to_id` | `ReferredToId` | The imported partner (derived id). |
| `member_in_charge_id`, `member_on_run_id`, `member_who_paid_id` | `MemberInChargeId`, `MemberOnRunId`, `MemberWhoPaidId` | Placeholder staff accounts (see Users). |
| `guardians_contacted`, `class_of_service` | `GuardiansContacted`, `ClassOfService` | Same names. |
| `description_of_service`, `patient_summary_from_screening`, `remarks_at_booth` | same names | |
| `referral_run_id` | `ReferralRunId` | The imported run (derived id). |
| `present_at_referral_party`, `follow_up`, `doctors_updated` | `PresentAtReferralParty`, `FollowUp`, `DoctorsUpdated` | |
| `amount_paid_usd`, `amount_paid_riels` | `AmountPaidUsd`, `AmountPaidRiels` | |
| `updated_at` | — | SaBai stamps `UpdatedAt` on every save (here: the import time), so upstream's is not carried (noted). |

A partner or run that upstream did not return (an older route set) is left unset on the referral and
counted in a note; the referral itself is still imported.

### Dental files

Files only exist in SaBai once the media phase copied them, so the links are made there, after the
patients' files: `dental.mouth_photo_file_id` sets `DentalConsult.ImageFileId` (only when it is empty:
a photo chosen in SaBai is never replaced), each `dental_attachments` row becomes a
`DentalAttachment` on the visit's consult (id derived from the visit and file ids, `CreatedAt` = the
file's). A link whose consult or file is not in SaBai (file failed, `--skip-files`, consult not
imported) is left out and counted in a note; run `media` again once fixed. A mouth photo whose file is
deleted upstream is not linked (upstream shows none either; SaBai refuses to link a deleted file),
but the file itself is imported flagged deleted. Entities in the report: `dental mouth photos`,
`dental attachments`.

### Patient numbers

Upstream shows a patient as `villageCode + id` (padded to 4) on screens and cards; SaBai shows
`villageCode + Number`. So `Number` is the upstream id, and the printed ids keep working. If
another patient here already has that number, Postgres assigns a new one and the run notes
`upstream patient X ... imported as number Y`. Afterwards the `Patients.Number` identity sequence
is moved forward to the highest number, so patients registered through the API never collide with
imported ones. That is the one SQL statement the tool runs itself (EF Core has no API for
sequences): a constant `setval(...)` with no input, which only ever moves the sequence forward.
Everything else is LINQ and tracked entities.

### Users

Records carry upstream user ids (`consults.doctor_id`, `broadcasts.created_by`, and on referrals
`member_in_charge_id`, `member_on_run_id`, `member_who_paid_id`). Each distinct upstream user that a
record refers to becomes a **placeholder staff account**: user name `upstream-<uuid>`, nickname = the
user's name (database source: `users.name`; tRPC: `usersRouter.list`; an upstream without that route:
the broadcast sender name when known, otherwise `Upstream user <first 8 hex>`); no password, no
roles, permanently locked out (cannot sign in). An admin can rename these accounts. Users nothing
refers to get no account (counted in a note). Upstream's `team`, `year`, `role`, `remarks` and
auth link have no counterpart on SaBai's staff accounts and are not imported (counted in notes).
Accounts are found by user name, so an existing `upstream-<uuid>` account (e.g. renamed by an
admin) is reused and never modified by a re-run.

Rows the import writes are attributed to an **`upstream-import`** staff account (same kind of
placeholder, also found by user name): the tool runs under a synthetic request context, so `AppDbContext` stamps
`UpdatedByUserId` with it and `AuditInterceptor` writes the usual audit entries with user name
`upstream-import` and request `IMPORT /upstream/data` (or `/media`). A re-run that changes nothing
writes no audit entries. `UpdatedAt` is the import time, as for any save.

### Pharmacy

Upstream's model: a stock row has a status (`active`, `discarded`, `donated`, `reserved`,
`dispensed`); placing an order (by active ingredient) splits stock rows and flips the reserved
rows to `reserved`, recorded in `order_items`. SaBai's model: a batch has `Quantity` and
`ReservedQuantity` (held by `OrderAllocation`s of pending orders), statuses active / discarded /
donated only.

**Upstream has no query for orders or order items** (`ordersRouter` only has the `create`
mutation), so no orders can be imported, and therefore no reservations either: every imported
batch has `ReservedQuantity = 0`, which keeps the check constraints and invariants trivially true.
Mapping of stock rows:

| Upstream status | Imported as |
| --- | --- |
| `active` | active batch, same quantity |
| `discarded`, `donated` | batch with that status |
| `reserved` | **active** batch with its quantity, remark `[Imported: reserved upstream for an order that could not be imported]` (judgment call: the units are still on the shelf; their order is lost, so pharmacists re-enter pending orders here and they reserve normally) |
| `dispensed` | **not imported** (skipped, noted): the units have left the shelf; here dispensing takes units off the batch |

New batches go through `MedicationStock.Create` with the same `StockChangeLog.ForCreate` rows the
API writes (by `upstream-import`); on a re-run changes go through `AdjustQuantity` / `ChangeStatus`
(which refuse to break a reservation made here since) with `StockChangeLog.ForUpdate` rows.
`medicationStockRouter.list` leaves out rows with quantity 0 (parents of splits), so split lineage
(`ParentStockId`) is not reconstructed, and a batch that dropped to 0 upstream after an earlier
import is not updated.

### Faces and consent

SaBai only enrols a face with the patient's current biometric consent (`BiometricConsent`); the
media phase checks it the same way. Upstream has no consent records. By default, faces are
enrolled only for patients who already have consent recorded in SaBai; the rest are skipped
(counted, and enrolled by a later `media` run once consent is recorded). With
`--assume-face-consent enrolled`, for each patient that upstream had enrolled in face search
(`rekognitionFaceId` set) and that yields a usable face, the tool records a
`BiometricFaceRecognition` consent attributed to `upstream-import`, with a note saying it was
derived from upstream's enrolment and is not a consent given in SaBai. Whether that is acceptable
is the clinic's decision. With `--assume-face-consent all` the same is done for **every** imported
patient with a photo, whether or not upstream had enrolled them (the note says consent was
assumed). Neither option touches a patient who already has a biometric consent record in SaBai: a
refusal or withdrawal recorded here, or a consent recorded by an earlier run and revoked since, is
respected on re-runs.
A photo with no detectable face is reported as a failure; the photo itself is still stored.

### When Qdrant is not reachable

Qdrant is often on a network only the SaBai API can reach. Run `media` (or `all`) with
`--skip-faces`: photos and files are stored as usual, no connection to Qdrant is made
(`ConnectionStrings__qdrant` is not needed), and the faces are counted as skipped with a note.
Then an admin opens **Settings > Face Index** in the SaBai app and presses **Re-index faces**
(`POST /faces/reindex`, progress on `GET /faces/reindex`). The API then embeds every stored patient
photo itself and enrols it, for patients with current biometric consent who have no enrolled face
yet. It can be repeated at any time (also after the face store was emptied) and never creates a
second face for a patient who has one.

Consent works as above, with one difference: with `--skip-faces` and
`--assume-face-consent`, the consent is recorded for each
such patient whose photo was stored, without
first checking that the photo yields a usable face (the importer does not analyse photos in this
mode). The server reports photos without a usable face when it re-indexes.

## Unmapped upstream data

Everything with a SaBai counterpart is imported. What follows is data that is **not**; each run counts
it in its notes (`upstream X row(s) not imported: ...`) so the loss is visible.

| Upstream | Why | Counted in the notes by |
| --- | --- | --- |
| `users.team`, `year`, `role`, `remarks`, `auth_user_id`, `created_at`, `updated_at` | SaBai's staff accounts (ASP.NET Identity) have no such fields; roles and sign-in are SaBai's own. | both (tRPC knows `team` only) |
| `orders`, `order_items` | SaBai has `Order`/`OrderAllocation`, but reservations would have to be re-allocated against its quantity model; not done (see Pharmacy). | database only; no query route |
| `stock_changes` | SaBai writes its own change log; upstream's history is not copied. | database only; no query route |
| `updated_at` of `village_codes`, `referral_partners`, `referral_runs`, `referrals` | SaBai stamps `UpdatedAt` on every save. `created_at` is kept. | both |
| `dental.image` | Legacy text column; SaBai's image is a file link (filled from `mouth_photo_file_id`). | database only |
| Files whose patient was deleted upstream (`files.patient_id` null) | Unreachable from the patient loop. | database only |
| `broadcasts.created_by` as an account link | Stored as the sender's name (SaBai keeps a string). | both |
| Rekognition faceprints | Cannot be moved; faces are re-enrolled from the photos. | both |
| `child_vitals` | Imported only by the database source (`vitalsRouter` does not return them). | tRPC |
| Stock rows with quantity 0 (split parents), dispensed stock | See Pharmacy. | tRPC (quantity 0), both (dispensed) |
| Soft-deleted files | The database source imports them flagged deleted; the tRPC source never sees them. | tRPC |

With the tRPC source the run also prints (every run) which of these that source cannot read.
Patients whose files' download links fail (e.g. upstream S3 not configured) are reported per patient.

## Tests

`SaBai.Tests/Import/`: guard and credential unit tests, mapping tests from recorded-shape fixtures
(`Fixtures/`; every referral state, outcome mapping, runs, summary, dental referral), and
`ImportIntegrationTests`, which run both phases twice against a fake tRPC
server and a fake image/file host into the real test stack (Postgres, RustFS, Qdrant) and check
every imported referral/run/dental/attachment field and that the second run changes nothing.
`DatabaseSourceImportTests` does the same from an upstream database
created on the test Postgres server from `upstream-database-schema.sql` and
`upstream-database-seed.sql` (both current to upstream migration 0042), with the upstream files
bucket in the test RustFS, and also checks a dry run (writes nothing), the unmapped-data notes, the
refusal of a database older than migration 0042, the read-only transaction and the
row-level-security check. The face model finds no face in the generated test images, so that
test uses a fixed embedding stored in the real Qdrant.

```sh
dotnet test --project SaBai.Tests/SaBai.Tests.csproj -- --treenode-filter "/*/SaBai.Tests.Import/*/*"
```

Nothing here has been run against a real upstream deployment: the wire format and data shapes are
taken from upstream's source and the `@trpc/server` / `@supabase/*` package sources. Try
`data --dry-run` first.
