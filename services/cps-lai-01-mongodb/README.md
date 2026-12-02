# CPS-LAI-01 MongoDB persistence foundation

This service owns the inactive-by-default MongoDB schema for `cpslai1`. It does not subscribe to MQTT, migrate existing data, expose Data Space resources, or modify MySQL/HCM/ACSM stores.

Configuration is environment-only. Copy `.env.example` values into the process environment; the service does not load credential files itself.

`npm run init` creates or reconciles validators and indexes, then exits. Tests use only random `cpslai1_db_test_*` databases and drop those isolated databases after validation. Never point `MONGODB_TEST_URI` at production infrastructure.

The five collections are `operational_records`, `cognitive_knowledge`, `ppu_events`, `hcm_episodes`, and `hcm_knowledge`. Unique domain identities make retries safe across process restarts. Operational identity includes source time/message identity, so equal measured values at different instants remain distinct records.

Operational MQTT ingestion is a separate process (`npm run start:ingestion`). It reuses the CPS-LAI-01 contracts and normalizer, subscribes only to data/status/OEE/health, and durably spools every accepted delivery before acknowledging it. It is disabled by default and requires both `CPSLAI1_MONGODB_INGESTION_ENABLED=true` and an explicit `CPSLAI1_MQTT_URL`; importing or initializing this package never connects to a broker. Invalid messages are written to the configured dead-letter JSONL file.

Cognitive output persistence is another independent process (`npm run start:cognitive-ingestion`). It subscribes only to the existing `acsm/cpslai1/learning` envelope, validates it with the cognitive service contract, refuses insufficient-evidence outputs, and uses a separate durable spool. It is disabled unless `CPSLAI1_MONGODB_COGNITIVE_INGESTION_ENABLED=true` is explicitly set.

PPU historical persistence (`npm run start:ppu-ingestion`) subscribes only to the existing non-retained `cpslai1/ppu/events` facts. It never consumes lifecycle state projections or commands and never derives a completion from a request/acknowledgement. Each event is append-only and idempotent by `eventId`; a different payload reusing an existing ID is retained in the spool as an explicit conflict. Activation requires `CPSLAI1_MONGODB_PPU_INGESTION_ENABLED=true`.

Local HCM persistence is an importable adapter (`startHcmPersistence`) rather than another HCM runtime. It accepts the existing complete episode and knowledge-item shapes, writes revisioned snapshots through a dedicated durable spool, and exposes a read-only reconciliation report for cross-collection links. It does not import or call Next.js APIs and remains disabled unless `CPSLAI1_MONGODB_HCM_INGESTION_ENABLED=true`.

The optional local MongoDB Query API is a separate, disabled-by-default process (`npm run start:query-api`). It binds to loopback by default, fixes `cpsId` to `cpslai1`, performs no schema initialization, and exposes only the versioned read routes documented in `../cps-lai-mongodb-common/openapi.yaml`. See `../cps-lai-mongodb-common/QUERY_API.md` for activation and security details.
