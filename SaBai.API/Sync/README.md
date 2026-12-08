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

Written: village codes, patients, visits, vitals (+ puberty, child vitals), eyesight, consults, diagnoses,
referrals (medical ones; dental ones travel on their dental row), referral partners and runs, dental consults (+ diagnoses, attachments and dental referrals), files (metadata),
medication ingredients, brands and stock, orders (+ order items), broadcasts. Deletes are sent too.

Not written:

- Staff accounts (upstream's `users` belong to Supabase Auth), stock change history (upstream's own
  trigger writes it; if the trigger needs `auth.uid()` the stock update will fail and stay queued with the
  error), and everything SaBai added: audit log, tags, consents, disclosure log, push subscriptions, faces.
- **Changes made before the sync was turned on.** Run `sabai-import` for the history; only later changes
  are queued.

Known differences, because the two models are not the same:

- **Dental referrals.** SaBai stores them as ordinary referrals of kind Dental; upstream keeps them as four columns of the `dental`
  row (`referred_for`, `referral_priority`, `referral_notes`, `recommended_facility`). A Dental referral is never written to `referrals`:
  changing, adding or deleting one rewrites its dental row. The oldest referral of the dental consult fills the columns (none clears
  them). Its text becomes the `dental_referral_reason` enum when it is one of `restorative`, `extraction`, `perio`, `other`,
  `not referred` (ignoring case), `Dental referral` means no reason, anything else is `other` with the text in front of the notes;
  further referrals are appended to the notes as `Also referred for: ...`; notes are cut to 255. A dental referral's state, outcome,
  run, booth, party and money have no upstream column and stay in SaBai.
- Patient soft delete has no upstream column: a deleted patient stays upstream.
- Patient photos and files are objects in RustFS, upstream reads Cloudinary and its own S3; the keys are
  written (`patient_image_public_id`, `files.s3_key`) but the old app cannot load those bytes.
- Reserved stock quantities and order dispensing details have no upstream column; stock is written with its
  on-hand quantity and status, orders with their status and the batches they hold.
- A new referral state folds into upstream's three: `Outgoing`/`Seen` to `Seen`, `None`/`New` to `New`,
  everything finished to `Completed`. Text longer than upstream's `varchar(255)` is cut.
- Upstream unique keys still apply: if the old app already made, say, vitals for the same visit, the write
  fails and stays queued until someone resolves it (see `SyncOutbox`).

## Looking at it

```sql
SELECT "EntityType", count(*), max("Attempts"), min("CreatedAt") FROM "SyncOutbox" GROUP BY 1;  -- what is waiting
SELECT "EntityType", "EntityId", "Attempts", "LastError" FROM "SyncOutbox" WHERE "Attempts" > 0;  -- what is stuck
```

An empty `SyncOutbox` means upstream is up to date.
