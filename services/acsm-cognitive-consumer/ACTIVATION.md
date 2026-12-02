# Cognitive HCM ingestion ownership

The browser and backend consumer read the same server-side setting:
`ACSM_COGNITIVE_HCM_INGESTION_OWNER` (`frontend` by default, or `backend`).
The root server layout injects the effective value into the frontend on its
first render. Additional providers confirm it through
`GET /api/acsm/cognitive-ingestion-config`; there is no independent public
browser environment setting.

Exactly one of these combinations must be used:

| Mode | `ACSM_COGNITIVE_HCM_INGESTION_OWNER` | `ACSM_COGNITIVE_CONSUMER_ENABLED` |
| --- | --- | --- |
| Current/frontend | `frontend` | `false` |
| Backend transfer | `backend` | `true` |

For a later operational transfer, configure the MQTT and HCM API settings,
provide durable spool paths, set both backend-mode values above, and then start
the consumer explicitly. The consumer refuses to start while ownership is
`frontend`. Changing ownership alone never starts the consumer. Restart the
Next.js application and consumer after a configuration change so both observe
the same environment.
