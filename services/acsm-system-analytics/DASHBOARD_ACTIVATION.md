# Dashboard analytics source

The dashboard source is selected server-side with
`ACSM_SYSTEM_ANALYTICS_SOURCE=frontend|backend`. The default is `frontend` and
does not poll the backend analytics endpoint.

Backend mode requires all of the following:

```env
ACSM_SYSTEM_ANALYTICS_SOURCE=backend
ACSM_SYSTEM_ANALYTICS_API_URL=http://127.0.0.1:3091
ACSM_SYSTEM_ANALYTICS_API_TOKEN=<optional bearer token>
NEXT_PUBLIC_ACSM_SYSTEM_ANALYTICS_POLL_MS=5000
NEXT_PUBLIC_ACSM_SYSTEM_ANALYTICS_MAX_AGE_MS=30000
```

The `acsm-system-analytics` service must separately be configured with
`ACSM_SYSTEM_ANALYTICS_ENABLED=true` and started explicitly. Selecting the
backend source does not start either service. Restart the Next.js application
after changing the source or server-side API settings.

The browser calls only `/api/acsm/system-analytics`. The Next.js server proxy
owns the backend URL and bearer token. Unavailable, missing, population-empty,
or older-than-allowed results clear both dashboard analytics states.
