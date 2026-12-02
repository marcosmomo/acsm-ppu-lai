# MES-LAI-01

Experimental deterministic MES provider-consumer on port `3104`. Standalone execution binds to loopback; the Compose profile binds inside its container so the existing Sidecar can reach it. It exposes read-only `GET /api/status` and `GET /api/v1/production-orders` APIs.

The existing Sidecar must register the equipment template in `docs/registration/mes-lai-01-sidecar-equipment.template.json`. Authorization remains at the Sidecar: only a negotiated token containing the `production-orders` resource may reach the upstream path.

`GET /api/v1/production-orders` also requires the dedicated `MES_LAI_01_API_TOKEN` Bearer credential. Keep the same secret only in the MES `.env.local` and the Sidecar `EQUIPMENT_UPSTREAM_TOKEN_MES_LAI_01`; never include it in registration payloads.
