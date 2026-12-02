# HCM JSON to MongoDB migration preparation

The migration utility reads the canonical HCM files directly. It does not call HCM APIs, so it cannot trigger HCM read-repair. Source paths are resolved exactly as the HCM repositories resolve them:

- `HCM_STORE_PATH`, or `<project cwd>/data/hcm-store.json`.
- `HCM_LEVEL2_STORE_PATH`, or `<project cwd>/data/hcm-level2-store.json`.

Both paths are resolved to absolute paths in the report. Missing, malformed, aliased, or structurally invalid sources block `--apply`.

## Read-only inventory

Dry-run is the default and does not connect to MongoDB:

```powershell
node scripts/migrate-hcm-json-to-mongodb.mjs
```

The report includes counts and normalized hashes for `hcm_episodes`, `hcm_events`, `hcm_knowledge`, `hcm_decisions`, `hcm_effectiveness`, and `hcm_level2_projections`; duplicate IDs; dangling references; episode status; provenance and human contribution coverage; document revisions; and systemic projection history integrity.

## Explicit future apply

Apply requires an explicit URI with host, port, and replica set, plus an explicit database. The URI database path, if present, must match `--database`. CPS databases are rejected. The connected server must report the requested replica set and PRIMARY state before any collection is created or document written.

```powershell
node scripts/migrate-hcm-json-to-mongodb.mjs `
  --apply `
  --mongo-uri 'mongodb://127.0.0.1:27018/?replicaSet=rs-acsm-test' `
  --database acsm_hcm_test
```

This command is documentation for a later, separately authorized migration; it was not run in Etapa 4B.7. Apply inserts original documents with their original domain IDs and fields plus MongoDB `_id`. Repeated identical documents are accepted. Divergent documents with the same ID stop the run and are never overwritten. A partial run can be resumed by rerunning `--apply` after resolving any reported conflict. Reconciliation compares source and destination IDs and hashes while ignoring MongoDB `_id` and adapter revision/order metadata.

The tool does not set `ACSM_HCM_STORAGE=mongodb`, change the JSON source files, remove destination documents, or perform the JSON to MongoDB cutover.

## Cutover authorization criteria

Before authorizing a historical copy, review and approve all of the following:

1. The two absolute source paths point to the intended, quiesced JSON snapshots and remain distinct.
2. Dry-run reports no duplicate IDs, invalid records, dangling references, invalid systemic identities, or inconsistent projection revision history.
3. Missing provenance and human-contribution fields are reviewed and accepted; they are not silently synthesized.
4. The selected MongoDB URI, port, replica set and database are explicitly approved, isolated from CPS databases, and backed up.
5. Apply completes and reconciliation reports zero missing or mismatched documents, with matching normalized hashes and references.
6. A separate cutover plan authorizes switching the canonical HCM storage mode only after application reads, writes, restart recovery, rollback, and operator ownership have been verified.

## MongoDB to JSON rollback export

`scripts/export-hcm-mongodb-to-json.mjs` prepares JSON-compatible stores from the six ACSM HCM MongoDB collections. It uses `createHcmMongoPersistence` for local and systemic store shapes, validates IDs/references/systemic history, and compares the live documents with the preserved JSON files as the pre-cutover baseline. The default mode is `dry-run`; it reads MongoDB and the baseline files, but writes nothing. The report includes current/baseline counts and normalized hashes, plus per-ID additions, updates, and baseline documents missing from MongoDB. Missing baseline documents, malformed identities/orders, duplicate domain IDs, invalid references, or invalid projection history block export.

Only top-level Mongo adapter metadata (`_id`, `_acsmRevision`, `_acsmOrder`) is removed. Domain `revision`, IDs, nested fields, provenance, `originalKnowledge`, human decisions, and effectiveness remain unchanged. Local lists follow `_acsmOrder`; systemic projections with no technical order are appended deterministically after ordered legacy projections.

The explicit export requires a new output directory and a cutover-window confirmation. It stages both JSON files, fsyncs them, then atomically renames the complete staging directory to the new output directory. Existing output directories are rejected. It never writes to either baseline path or automatically switches `HCM_STORE_PATH`, `HCM_LEVEL2_STORE_PATH`, or `ACSM_HCM_STORAGE`.

```powershell
node scripts/export-hcm-mongodb-to-json.mjs `
  --mongo-uri 'mongodb://<approved-host>:<port>/?replicaSet=<approved-replica-set>' `
  --database acsm_db

node scripts/export-hcm-mongodb-to-json.mjs `
  --export `
  --confirm-cutover-window `
  --mongo-uri 'mongodb://<approved-host>:<port>/?replicaSet=<approved-replica-set>' `
  --database acsm_db `
  --output-dir '..\rollback-exports\hcm-<unique-cutover-id>'
```

The confirmation is an operator attestation, not a process-discovery mechanism. Before `--export`, stop every ACSM HCM writer and wait for in-flight transactions to finish; specifically stop all Next.js replicas, the cognitive consumer/retry loop, and governance HCM recovery. Drain or preserve cognitive spool and governance HCM outbox entries, and record which were delivered, pending, or rejected. The export process cannot prove that deployment workers outside its Mongo connection are stopped; the operator must verify this window. A future hard interlock would require writer-gate participation by every MongoDB adapter writer.

Rollback sequence: preserve the canonical JSON baseline and MongoDB backup; stop writers and dependent HCM consumers; dry-run with the same baseline paths; review the per-ID change report; export to a new directory; validate both JSON documents and hashes/references; rehearse service loading against the exported paths in an isolated environment; only then coordinate `ACSM_HCM_STORAGE=json` and the two path variables for every process at restart. Do not point production at the old JSON baseline after MongoDB has accepted writes. Do not delete the MongoDB copy or the original JSON files after rollback. Keep the output directory and report as rollback evidence.

Real rollback remains gated on a tested operational quiescence procedure, access to a transaction-capable approved MongoDB replica set, and an isolated rehearsal that exercises restart/load behavior. The tool requires the explicit confirmation flag and rejects unsafe data/output conditions, but it cannot independently detect idle or externally managed application writer processes.
