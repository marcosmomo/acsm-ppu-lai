# D4.43A automated validation environment

Isolated Playwright and JMeter assets for the ACSM-PPU-LAI ecosystem. MOCK is the default and only mode intended for CI. CONTROLLED_LIVE is opt-in, single-worker, read-oriented and must use pre-authorized experimental identities/resources. Nothing here modifies the remote Data Space, Sidecar, physical CPS/PLC, MongoDB, HCM or production governance automatically.

## Prerequisites (Windows PowerShell)

```powershell
npm install
npx playwright install chromium
```

Apache JMeter 5.6.3 must be installed separately and `jmeter.bat` available. Credentials are supplied only as process properties/environment values; never add them to the CSV, JMX or repository.

## Functional MOCK test

```powershell
$env:D443A_MODE = 'MOCK'
npm run test:d443a
npm run e2e:d443a:config
npm run e2e:d443a:mock
```

The mock test uses an experimental production-order fixture because the actual MES provider is read-only. It exercises Discovery → Offer → Negotiate → Agreement → direct Sidecar and ACSM-backend consumption for three CPS, then a simulated Plug → human Approve → Play → Stop → Maintenance → Return → Unplug lifecycle. It first proves Play is blocked before approval.

## Initial JMeter run: 1 thread × 1 loop

Start only after the required credentials are provisioned. Credentials are read by JMeter from process environment variables and are never passed as `-J` command-line properties. The Data Space M2M key, Sidecar resource Bearer and ACSM administrator session are distinct credentials. JMeter is configured not to save request/response headers, bodies, URLs or sampler data.

```powershell
$env:D443A_M2M_KEY = Read-Host 'Authorized Data Space M2M key'
$env:D443A_SIDECAR_BEARER = Read-Host 'Authorized resource-scoped Sidecar Bearer token'
jmeter.bat -n -t test\experimental\d443a\jmeter\D443A-ecosystem.jmx `
  -JD443A_THREADS=1 -JD443A_LOOPS=1 `
  -Jsample_variables=scenarioId,executionId,federationId,assetId,resourceId,contractRef `
  -JD443A_RESULTS=test\experimental\d443a\artifacts\jmeter-results.csv `
  -l test\experimental\d443a\artifacts\jmeter-results.jtl
Remove-Item Env:D443A_M2M_KEY
Remove-Item Env:D443A_SIDECAR_BEARER
```

The plan has four Thread Groups: A. ACSM API/PPU read-only probes, B. Data Space Control Plane GETs, C. direct Sidecar Data Plane, and D. ACSM → Sidecar E2E consumption. Create/Join/Register/Negotiate are not load-loop samplers. Agreement is disabled unless `D443A_ENABLE_AGREEMENT=true` and the agreement credentials/reference are present in the environment. ACSM → Sidecar is disabled unless `D443A_ENABLE_ACSM_CONSUME=true`, a valid `D443A_ACSM_ADMIN_COOKIE` is present and the same ACSM process already holds the active contract for that session. A Sidecar Bearer never authenticates an ACSM route.

The 5 × 50 reference configuration is prepared but must not be run automatically:

```powershell
# Run only after environment-owner authorization and a successful 1x1 baseline.
jmeter.bat -n -t test\experimental\d443a\jmeter\D443A-ecosystem.jmx `
  -JD443A_THREADS=5 -JD443A_LOOPS=50 `
  -Jsample_variables=scenarioId,executionId,federationId,assetId,resourceId,contractRef `
  -JD443A_RESULTS=test\experimental\d443a\artifacts\jmeter-results-5x50.csv `
  -l test\experimental\d443a\artifacts\jmeter-results-5x50.jtl
```

## Aggregate metrics

```powershell
npm run metrics:d443a -- test\experimental\d443a\artifacts\jmeter-results.csv test\experimental\d443a\artifacts\metrics-summary.json
```

Playwright records client wall-clock elapsed time and leaves `latencyMs` null. JMeter records elapsed and its native latency. Summaries include samples, mean, median, p90/p95/p99, min/max, throughput, error rate and duration; small samples are labeled exploratory.

## CONTROLLED_LIVE gate

This implementation does not automatically run live writes. To inspect the real UI read-only, provide the ACSM URL and the explicit safety confirmation:

```powershell
$env:D443A_MODE = 'CONTROLLED_LIVE'
$env:D443A_CONTROLLED_LIVE_CONFIRM = 'I_UNDERSTAND_NO_PHYSICAL_WRITES'
$env:D443A_ACSM_BASE_URL = 'https://authorized-experimental-acsm.example'
npm run e2e:d443a -- --grep 'CONTROLLED_LIVE'
```

Before the first integrated trial, obtain written owner authorization; restore the missing M2M contract and original JMX for review; pre-create an experimental federation/memberships/resources without deleting existing records; provision distinct MES/ACSM/CPS identities and resource-scoped, federation-scoped tokens; verify a simulated CPS/PPU runtime with no PLC write path; record payload size and network topology; and review sanitization. Do not enable live PPU clicks unless the isolated simulator and governance profile are both verified.

See [TRACEABILITY.md](TRACEABILITY.md) and [RESULTS-TEMPLATE.md](RESULTS-TEMPLATE.md).
