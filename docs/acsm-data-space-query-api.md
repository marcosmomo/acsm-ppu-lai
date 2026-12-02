# ACSM Data Space read-only query API

Base path: `/api/data-space/acsm`. Every GET, including `openapi.json`, requires `Authorization: Bearer <ACSM_DATA_SPACE_QUERY_TOKEN>`. This token is a dedicated query credential and must not reuse MongoDB or administrative credentials.

## Resources

| Path | MongoDB representation |
| --- | --- |
| `/hcm/episodes` | `hcm_episodes` |
| `/hcm/events` | `hcm_events` |
| `/hcm/knowledge` | `hcm_knowledge` |
| `/hcm/decisions` | `hcm_decisions` |
| `/hcm/effectiveness` | `hcm_effectiveness` |
| `/hcm/level2` | `hcm_level2_projections` |
| `/operational-states` | Per-CPS documents in `cps_operational_state`; the internal read-model singleton is excluded |
| `/system-analytics/history` | Flattened `snapshots` and `learningHistory` arrays from the `acsm-system-history` singleton |
| `/system-analytics/latest` | Projected `latest` value from `acsm-system-analytics-latest`; idempotency keys are excluded |

All resources support `id`, `cpsId`, `from`, `to`, `source`, `type`, `provenance`, `limit` (1–100), `order` (`asc` or `desc`) and opaque `cursor`. Unsupported parameters are rejected. Filters are scalar values only and are never passed through as MongoDB operators.

The response contract is `{ apiVersion, resource, data, page, provenance, generatedAt }`. `data` contains projected records: MongoDB metadata, credentials, infrastructure secrets, raw payloads, `originalKnowledge`, free human text and curation material are excluded by default. `synthetic` and `physicalValidation` make the evidence class explicit.

The runtime requires `ACSM_MONGODB_URI`, `ACSM_MONGODB_DATABASE=acsm_db`, the existing operational MongoDB credentials, and `ACSM_DATA_SPACE_QUERY_TOKEN`. Connection uses runtime schema mode and verifies the replica set and all nine pre-provisioned collections without creating or changing schema.

The machine-readable OpenAPI 3.1 document is served at authenticated `GET /api/data-space/acsm/openapi.json`.
