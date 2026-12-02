# D4.43B integrated execution readiness

Checked at `2026-11-18T22:48:58-03:00`. This is a readiness record, not evidence of a successful performance experiment or of sovereignty/security.

## Toolchain

| Item | State | Evidence |
|---|---|---|
| Playwright | Ready, version 1.65.1 | `npx playwright --version`; config lists three tests |
| Chromium | Ready | Playwright Chromium/headless-shell build 1255 installed |
| Java | Available, 24.0.2 | `java -version` |
| Apache JMeter | Absent from PATH | `jmeter.bat` not found; no JMeter run performed |
| JMX | XML valid | `jmeter/D443A-ecosystem.jmx` parsed successfully |
| Parameters | Updated from read-only official discovery | `config/parameters.csv` |

Java is available, but JMeter compatibility can only be confirmed after JMeter 5.6.3 is installed and its startup check succeeds.

## Runtime services

| Component | Endpoint/port | State |
|---|---|---|
| ACSM | `127.0.0.1:3000` | listening; `GET /api/acsm` returned 200 |
| Sidecar | `127.0.0.1:3100` | listening; protected proxy probe reached the process but returned 404 without a provisioned resource token |
| CPS-LAI-01 | `127.0.0.1:3101` | listening; OpenAPI returned 200 |
| CPS-LAI-02 | `127.0.0.1:3102` | listening; OpenAPI returned 200 |
| CPS-LAI-03 | `127.0.0.1:3103` | listening; OpenAPI returned 200 |
| MES-LAI-01 | `127.0.0.1:3104` | started with existing npm script; status returned 200 |
| ACSM Data API | `127.0.0.1:3110` | listening; unauthenticated OpenAPI returned the expected 401 |
| MongoDB | `127.0.0.1:27017` | listening; CPS and ACSM Data API processes have active connections |
| Remote Data Space | `https://dataspace-v2.vercel.app` | unauthenticated and authenticated read-only Discovery returned 200 |
| Cloudflare | local processes | two `cloudflared` processes active; repository contains only an example tunnel config, so the effective hostname/tunnel mapping was not changed or asserted |

## Read-only interface inspection

The Playwright `CONTROLLED_LIVE` inspection passed against `http://127.0.0.1:3000`. It verified the real Plug Phase UI and opened Plug Services API without issuing Plug, Play, Stop, Maintenance, Return, Unplug, publication or negotiation actions. The separate Windows Computer Use helper was unavailable due repeated service timeouts; this did not affect the Playwright result.

## JMeter authentication review

- Removed the global Bearer header.
- Data Space Discovery uses only `X-M2M-Key`, read from `D443A_M2M_KEY` in the process environment.
- Offer remains a public GET, matching the implementation.
- Agreement uses the real `contractRef` query and distinct M2M/Sidecar-admin headers; it is disabled unless explicitly provisioned.
- Direct Sidecar uses only the resource-scoped `D443A_SIDECAR_BEARER`.
- ACSM consumption uses a distinct ACSM administrator session cookie and requires an active contract in the same ACSM process/session. It is disabled by default.
- No credential is accepted through the CSV, JMX literal, command line, JTL, response body, headers or sampler data.

The 1×1 JMeter run was not executed: JMeter is absent, no Sidecar resource Bearer was supplied, and no matching ACSM session/contract was provisioned. Running it in that state would only produce authentication/routing failures.

## Missing references

The referenced source files remain absent. Expected destinations, without creating placeholders or inventing content:

- `docs/contracts/M2M-API-versão0911.md`
- `test/experimental/d443a/jmeter/reference/Cenario2-carga.jmx`
