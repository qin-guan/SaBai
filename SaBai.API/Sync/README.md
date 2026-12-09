# Upstream write-back (temporary)

Every change made in SaBai is also written, within moments, to the legacy
[project-sabai](https://github.com/NUS-Project-SaBai/project-sabai) Postgres database
(Supabase), so the old app keeps working on current data while clinics move over. Remove it
(this folder, the two `Sync*` tables, the hook in `Program.cs`) when the old app is retired.

It is **off by default**. To turn it on, set on the API:

```sh
UpstreamSync__Enabled=true
UpstreamSync__ConnectionString='Host=db.<project>.supabase.co;Database=postgres;Username=postgres;Password=...;SSL Mode=Require'
```

Use the direct (or session pooler) connection, not the transaction pooler. Put the
connection string in the environment, never in a committed file.

## How it works

1. `SyncOutboxInterceptor` writes a `SyncOutbox` row for every created, changed or deleted row of a
   synced type, in the **same transaction** as the change. A change is never saved without being queued,
   and a failing Supabase never fails or slows a clinic request.
2. `UpstreamSyncWorker` (a hosted service) drains the outbox in order, woken as soon as something is
   queued (and every 10 s otherwise). Several changes to one row are sent once, as the row is now.
   A row that fails stays queued and is retried with growing delays (up to 5 min), with the error in
   `SyncOutbox.LastError`; it does not block other rows. One API instance writes at a time
   (Postgres advisory lock).
3. `UpstreamTables` maps each SaBai entity onto upstream's schema (the reverse of `SaBai.Import`'s
   `UpstreamMapper`), and `UpstreamSession` writes it as `INSERT ... ON CONFLICT (id) DO UPDATE` in one
   upstream transaction, so a retry is harmless.

### Keys

- Rows imported by `SaBai.Import` have ids derived from the upstream id (`DeterministicIds`), which is
  turned back into the upstream id. Upstream UUID keys (`users`, `referral_partners`) are found by comparing
  against the derived ids of the upstream rows.
- Rows created in SaBai get an upstream key allocated from upstream's sequence **before** the first
  write and saved in `SyncIdMap`, so a crash between the two never creates a duplicate. A new patient
  tries to take its card number (`Patient.Number`) as upstream id, and falls back to the sequence when
  that id is taken.
- A row that points at one upstream has not seen yet (a consult whose visit is still queued) is
  written first, so queue order never matters.
- A staff member that upstream has no `users` row for gets one, without a Supabase login.

## What is written, and what is not

Written: village codes, patients, visits (with registration remarks), vitals (+ puberty, child vitals), eyesight, consults,
diagnoses, referrals (medical ones; dental ones travel on their dental row), referral partners and runs, dental consults (+ diagnoses,
mouth photo, attachments and dental referrals), files (metadata), medication ingredients, brands and stock, orders (+ order items and
the stock rows they reserve), broadcasts. Deletes are sent too.

Not written:

- Staff accounts (upstream's `users` belong to Supabase Auth; a `users` row is only created, with a name, when a written row needs
  one) and everything SaBai added: audit log, tags, consents, disclosure log, PN ledger, push subscriptions, faces.
- Stock change history is not written by the sync: upstream's own trigger writes it for every stock insert or update, attributed to
  the staff member who made the change here (see "Stock history").
- **Changes made before the sync was turned on.** Run `sabai-import` for the history; only later changes are queued.

### Audit: every SaBai field that has an upstream counterpart

Audited against upstream `main` (`225e3341`, migrations up to 0043; eyesight after-glasses from `2ff7c48e`, migration 0044; brushing frequency, dental referral rows and low-vision checks from `30da2ecf`, migrations 0045 to 0047). The writer targets upstream at 0047. "Before" is what the writer did before the audit pass, "Now"
what it does. Fields not listed have no upstream column (the list of those is under the table).

| SaBai entity.field | Upstream table.column | Before | Now |
| --- | --- | --- | --- |
| VillageCode: Code, Name, ColorHex, IsVisible, CreatedAt, UpdatedAt | `village_codes`: code, name, color_hex, is_visible, created_at, updated_at | written | written |
| Patient: Name, IdentificationNumber, ContactNo, Gender, DrugAllergy, DateOfBirth, HasPoorCard, HasBS2Card, HasSabaiCard | `patients`: name, identification_number, contact_no, gender, drug_allergy, date_of_birth, has_poor_card, has_bs2_card, has_sabai_card | written | written (also when edited by `PATCH /patients`, #528) |
| Patient: PhotoStoredFileName, LatestFaceId | `patients`: patient_image_public_id, rekognition_face_id | written as keys | written as keys (the old app cannot load them; face id changes made by a reindex or consent withdrawal bypass the outbox) |
| Patient: Number | `patients.id` (preferred key, sequence when taken) | written | written |
| Patient: IsDeleted, DeletedAt | none | not written | **skipped**: upstream has no soft delete, see below |
| Visit: Date, PatientId, VillageCodeId | `visits`: date, patient_id, village_code_id | written | written |
| Visit: RegistrationRemarks | `visits.registration_remarks` (0043) | **missing** | written (trimmed text; blank clears it) |
| Visit delete (SaBai cascades to vitals, eyesight and the dental record) | `visits` delete | the delete failed upstream when the visit had a dental row | the dental row, its diagnoses and attachments (and, since 0046, its referrals row) are removed first; vitals and eyesight cascade upstream |
| Vitals: Height, Weight, Temperature, Systolic, Diastolic, HeartRate, HemocueCount, DiabetesMellitus, UrineTest, BloodGlucoseNonFasting, BloodGlucoseFasting, Hba1c, Others | `vitals`: same names (snake case) | written | written |
| ChildVitals: GrossMotor, RedReflex, Scoliosis, Pallor, OralCavity, Heart, Abdomen, Lungs, HernialOrifices | `child_vitals`: same names | written | written (scoliosis and pallor set by #528 included) |
| PubertyAssessment: Pubarche(+Age), Thelarche(+Age), Menarche(+Age), VoiceChange(+Age), TesticularGrowth(+Age), AdditionalNotes | `puberty`: same names | written | written |
| Eyesight (incl. the prescribed glasses degrees that `/glasses` edits) | `eyesight`: left/right_eye_degree, _pinhole, _astigmatism, comments, left/right_prescribed_glasses_degree | written | written |
| Eyesight: Left/RightEyeDegreeAfterGlasses (upstream #532) | `eyesight.left/right_eye_degree_after_glasses` (0044) | n/a (new) | written (blank clears it); the upstream database must be at migration 0044 |
| Consult: Date, PastMedicalHistory, Consultation, TreatmentPlan, Remarks, DoctorId, VisitId | `consults`: date, past_medical_history, consultation, treatment_plan, remarks, doctor_id (a `users` row), visit_id | written | written |
| Consult: ReferredFor, ReferralSummary, ReferralNotes | none (upstream keeps them on the referral) | not written | not written (the referral rows carry them; editing a consult's summary updates its referrals, which are queued) |
| Diagnosis: Details, Category, ConsultId; added, changed and removed by `PATCH /consults/{id}` | `diagnosis`: details, category, consult_id; insert, update, delete | written (each add, change and delete queues its own row) | written; verified end to end |
| Diagnosis: CodingSystem, Code, CodeDisplay | none | not written | not written |
| Referral (medical): ReferredFor, ReferralSummary, ReferralNotes, ReferralState, CreatedAt, UpdatedAt, ConsultId | `referrals`: referred_for, referral_summary, referral_notes, referral_state, created_at, updated_at, consult_id | written | written (state folds into New/Seen/Completed) |
| Referral: ReferredToId, ReferralRunId | `referrals`: referred_to_id, referral_run_id | written | written |
| Referral booth: MemberInChargeId, GuardiansContacted, ClassOfService, DescriptionOfService, PatientSummaryFromScreening, RemarksAtBooth | `referrals`: member_in_charge_id, guardians_contacted, class_of_service, description_of_service, patient_summary_from_screening, remarks_at_booth | written | written |
| Referral party: MemberOnRunId, PresentAtReferralParty, FollowUp, DoctorsUpdated, ReferralPartyResults / ReferralOutcome | `referrals`: member_on_run_id, present_at_referral_party, follow_up, doctors_updated, referral_outcome | written | written (**lossy**: two SaBai fields, one column: the party results win, the booth outcome is used when there are none) |
| Referral money: AmountPaidUsd, AmountPaidRiels, MemberWhoPaidId | `referrals`: amount_paid_usd, amount_paid_riels, member_who_paid_id | written | written |
| Referral: Priority, RecommendedFacility (medical) | none (only the dental row has them) | not written | not written |
| Referral (dental) | `dental`: referred_for, referral_priority, referral_notes, recommended_facility | written on the dental row | unchanged (see "Known differences"). Since upstream's migration 0046 its trigger makes a `referrals` row (dental_id) from these columns and refuses to take an issued one back: when SaBai has no referral (any more) for a dental row upstream has issued one for, the columns are left as they are |
| Referral (dental): state, booth, party, money, run, partner | `referrals` row with `dental_id` (0046) | not written | written onto the row upstream's trigger made, for the referral the columns carry; what it is for, its summary and notes stay the trigger's |
| DentalConsult: BrushingFrequency | `dental.brushing_frequency` | written (old labels) | daily labels of upstream's 0045 (`more than twice a day`, `once a day`, `less than once a day`, `never`) |
| Eyesight: low-vision checks (12 columns, upstream #545) | `eyesight.low_vision_results` jsonb (0047, camelCase keys) | n/a (new) | written |
| ReferralRun: Date, Time, IsAcceptingNewReferrals, CreatedAt, UpdatedAt | `referral_runs`: date, time, is_accepting_new_referrals, created_at, updated_at | written | written |
| ReferralPartner: Name, Remarks, IsActive, CreatedAt, UpdatedAt | `referral_partners` (uuid key = SaBai id) | written | written |
| DentalConsult: every history, exam and treatment field, Remarks, RecordedAt | `dental`: same columns, created_at | written | written |
| DentalConsult: Fluoride/Sealant/Sdf/Scaling dates | none | not written | not written |
| DentalConsult: Diagnoses (list) | `dental_diagnosis` (rows replaced on each write) | written | written |
| DentalConsult: ImageFileId (mouth photo) | `dental.mouth_photo_file_id` (the file is written first) | written | written; verified |
| DentalAttachment | `dental_attachments` (visit_id, file_id; replaced on each write) | written | written; removal and dental delete clear the rows |
| StoredFile: PatientId, StoredFileName, FileName, Description, IsDeleted, CreatedAt | `files`: patient_id, s3_key, file_name (+ content_type from the extension), description, is_deleted, created_at | written | written (soft delete sets `is_deleted`) |
| StoredFile: SizeBytes, bytes | none (bytes are in RustFS, upstream reads its own S3) | not written | not written |
| MedicationActiveIngredient: Name, UnitOfMeasurement, FallBelow, Remarks | `medication_active_ingredients` | written | written |
| MedicationActiveIngredient: RxNormCode, AtcCode | none | not written | not written |
| MedicationBrand: Name, ActiveIngredientId, Remarks | `medication_brands` | written | written |
| MedicationStock: MedicationBrandId, Expiry, Location, StockStatus, Remarks | `medication_stock`: medication_brand_id, expiry, location, stock_status, remarks | written | written |
| MedicationStock: Quantity, ReservedQuantity | `medication_stock.quantity` | written the on-hand quantity, reservations ignored, so upstream still saw reserved units as free | written as **quantity minus reservations**; each reservation is a row of its own (next row) |
| Order: ConsultId, DosageInstructions, Quantity | `orders`: consult_id, dosage_instructions, quantity | written | written |
| Order: Status | `orders.status` (PENDING, APPROVED, CANCELLED) | written `DISPENSED`, **not an upstream value: every dispensed order failed and stayed queued** | Dispensed is written as `APPROVED` |
| Order: Remarks, DispensedById, DispensedAt, CreatedAt, MedicationActiveIngredientId | none (upstream derives the medication from the reserved stock) | not written | not written |
| OrderAllocation (order, batch, quantity) | `order_items` (order_id, stock_id) + a `medication_stock` row | items pointed at the whole batch, whose status was never changed | one `medication_stock` row per allocation: `reserved` while pending, `dispensed` once handed out, emptied and `active` when released; items point at it (see "Orders and stock") |
| StockChange (history) | `stock_changes` | not written (and any stock write failed on a real upstream: its trigger refuses a write without a user) | written by upstream's own trigger for the staff member who made the change |
| Broadcast: Title, Body, Severity, CreatedAt, PublishedAt, Attempts | `broadcasts` | written | written |
| Broadcast: CreatedBy (email or username) | `broadcasts.created_by` (a `users` row) | always null | the matching staff member's `users` row (null when the sender is not a staff account here) |
| StaffUser (nickname) | `users.name` | a row is created when a written row needs one | unchanged: the name is written once at creation, later renames are not sent (upstream's `users` rows belong to the old app and Supabase Auth) |

No upstream column, so never written: `Patient.ToGetReport`, `Patient` tags, consents, disclosures and faces, `Visit.Status`, `Vitals`,
`Eyesight` and `DentalConsult` `RecordedAt` (apart from dental's `created_at`), the PN ledger, audit log, push subscriptions, staff
accounts and roles, stock split links (`ParentStockId`) and concurrency versions.

### Orders and stock

Upstream reserves **whole `medication_stock` rows by status** (`reserved`, then `dispensed` or back to `active`), splitting a batch when
an order takes only part of it (the parent is zeroed, the child holds the units). SaBai keeps one batch and a reserved **quantity**
(`ReservedQuantity`) with an `OrderAllocation` per order and batch. The writer reproduces upstream's own split convention so that the
old app's pending-orders page and its approve/cancel buttons read and work on SaBai's orders:

- The batch row is written with `quantity = Quantity - ReservedQuantity` and its own status (active, discarded, donated).
- Each allocation of a pending order is a row of its own (same brand, expiry, location and remarks), `reserved`, with the allocated
  quantity. Its key is allocated from upstream's sequence the first time and remembered in `SyncIdMap`
  (`UpstreamTable = 'medication_stock:reservation'`, the local id is derived from order and batch). `order_items` point at it.
- A dispensed order's rows are `dispensed` with the quantity handed out and the order is `APPROVED`; the batch row already lost those
  units (SaBai reduces the batch when it dispenses).
- A cancelled, changed, reallocated or deleted order releases its rows: they are emptied (`quantity = 0`) and set back to `active`,
  never deleted, because `stock_changes` refers to them; `order_items` are removed and the batch row gets the units back.
- A write to a batch also rewrites the rows of the orders that hold it, so a moved location or a changed expiry reaches the row a
  pharmacist picks from upstream. A write of an order writes its batches first.
- Imported pending orders (upstream rows that were whole and `reserved`) become this shape on their first write after the import: the
  original row is zeroed and a new reserved row takes the units. Nothing is lost (the totals are the same), the original row id just
  stops being the order's item.
- **Lossy**: `Order.Remarks`, the dispensing user and time, and the ingredient of an order that holds nothing (cancelled) have no
  upstream column. Several orders on one batch are several rows upstream. If the old app approves or cancels a SaBai order, that only
  changes upstream; nothing comes back.

### Stock history

Upstream's trigger (`log_medication_stock_changes`) logs every `medication_stock` insert or update in `stock_changes`, and **raises**
unless `app.current_user_id` (a `public.users` id) is set for the transaction, or `app.bypass_triggers` is `true`. Before this pass every
stock write on a real upstream failed. The writer now sets `app.current_user_id` for each stock write to the staff member who made the
change here (`UpdatedByUserId`; the order's dispenser or last editor for reservation rows), creating their `users` row when upstream has
none, so the old stock history shows who did it. With no known staff member (a row changed by the system, or deleting an order) it sets
`app.bypass_triggers` instead: the write goes through but no history row is made. The history shows reservations as quantity changes
(the batch goes down, the reservation row appears), the same as upstream's own split. SaBai's own `StockChange` rows are never copied.

### Skipped, with the reason

- **Patient soft delete** (`IsDeleted`, `DeletedAt`): upstream has no such column and every upstream table points at `patients` with a
  restricting foreign key, so deleting the row would either fail or destroy the visits, consults and files of a patient the owner may
  restore. A deleted patient stays upstream as it was; a later restore needs nothing. If the old app must hide deleted patients,
  upstream needs a column first.
- **Order remarks, dispensing details, consult referral text, medical referral priority and facility, diagnosis coding, dental
  treatment dates, `ToGetReport`, file sizes, ingredient codes**: no upstream column, nothing to map to.
- **Staff renames**: not sent. Upstream's `users` rows (name, team, year, role) are the old app's own roster; sending every staff
  change would also queue a row per sign-in. A staff member is created upstream once, by name, when something they wrote needs them.
- **Face ids changed by a reindex or a consent withdrawal** use `ExecuteUpdate` and so do not queue the patient; the next change to the
  patient writes the current id. The value is a Qdrant id, not a Rekognition id, either way.

## Looking at it

```sql
SELECT "EntityType", count(*), max("Attempts"), min("CreatedAt") FROM "SyncOutbox" GROUP BY 1;  -- what is waiting
SELECT "EntityType", "EntityId", "Attempts", "LastError" FROM "SyncOutbox" WHERE "Attempts" > 0;  -- what is stuck
```

An empty `SyncOutbox` means upstream is up to date.

### Twice-daily brushing

Before deploying the `TwiceADay` option with upstream sync enabled, apply
[`sql/add-twice-daily-brushing.sql`](sql/add-twice-daily-brushing.sql) to the legacy
database. Its enum must accept `twice a day`, which the sync now writes. The SQL
is additive and changes no historical answers. The legacy app also needs to
recognize the new label if dental records are still edited there. SaBai's own
Postgres column stores enum names as text and needs no schema migration.
