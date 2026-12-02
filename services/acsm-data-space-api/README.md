# ACSM-PPU-LAI Data Space API

Native Windows, read-only REST facade for `acsm_ppu_lai_db`. It exposes only
sanitized operational-state, governance, HCM and system-analytics projections.
It does not expose PPU commands, outbox records, ingestion queues, credentials,
raw human content or write methods.

Start from the repository root after creating `.env.local` from `.env.example`:

```powershell
node --env-file=services/acsm-data-space-api/.env.local services/acsm-data-space-api/main.js
```

The Sidecar must use a separate upstream credential:

```dotenv
# Sidecar
EQUIPMENT_UPSTREAM_TOKEN_ACSM_PPU_LAI=<same strong value>

# This API
ACSM_SYSTEM_QUERY_API_TOKEN=<same strong value>
```

Before real registration, the Sidecar equipment policy must explicitly add
`acsm-ppu-lai` on port `3110`. Existing mappings for `cpslai1`, `cpslai2` and
`cpslai3` must remain unchanged. The registration templates are under
`docs/registration/`; they do not execute network requests.
