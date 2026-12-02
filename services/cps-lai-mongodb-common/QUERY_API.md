# CPS-LAI MongoDB Query API v1

This module implements the shared, read-only REST contract used by the three CPS MongoDB services. It is not a Data Space integration and does not initialize schemas, create indexes, subscribe to MQTT, or execute PPU operations.

## Endpoints

- `GET /api/v1/operational`
- `GET /api/v1/cognitive`
- `GET /api/v1/ppu/events`
- `GET /api/v1/hcm/episodes`
- `GET /api/v1/hcm/knowledge`
- `GET /openapi.json`

All resource endpoints support `id`, `from`, `to`, `limit`, `cursor`, and `order`. Additional exact-match filters are documented in `openapi.yaml` and by `/openapi.json`. Unknown parameters are rejected. The maximum page size is 100.

Every server fixes `cpsId` and the database name at startup. Clients cannot select a database, collection, projection, sort field, or MongoDB operator.

## Safe activation

The API is disabled by default and binds to `127.0.0.1`. Enabling bearer authentication requires a token:

```text
CPSLAI1_QUERY_API_ENABLED=true
CPSLAI1_QUERY_API_AUTH_MODE=bearer
CPSLAI1_QUERY_API_TOKEN=<secret supplied through the process environment>
```

Use the corresponding `CPSLAI2_` or `CPSLAI3_` prefix for the other services. `AUTH_MODE=none` is available only for explicitly isolated development environments. No CORS headers are emitted and no external interface is selected automatically.

Start commands are intentionally manual:

```text
npm run start:query-api
```

## Protection

The response removes MongoDB `_id`, credential-like fields, raw cognitive payloads, PPU actors and human decisions, HCM snapshots, event/decision bodies, original knowledge, and curation details. Resource identity, timestamps, hashes, bounded evidence, provenance, and Data Space-ready metadata remain available.

The server uses only `find`, `sort`, `limit`, and `toArray`. Its MongoDB client disables retryable writes and does not call the persistence initialization functions.
