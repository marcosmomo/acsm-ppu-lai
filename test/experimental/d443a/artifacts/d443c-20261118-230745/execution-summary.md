# D4.43C — First controlled JMeter measurement

Execution started at `2026-11-18 23:07:54 -03:00` with Apache JMeter 5.6.3, one thread and one loop. Only read-only, correctly authenticated samplers were executed. This four-sample run is exploratory and has no claim of statistical precision.

## Executed

| Thread Group | Operation | HTTP | Elapsed | Latency | Connect | Result |
|---|---|---:|---:|---:|---:|---|
| A. ACSM API / PPU | `GET /api/acsm/plug` | 200 | 1053 ms | 864 ms | 111 ms | PASS |
| A. ACSM API / PPU | `GET /api/acsm/play` | 200 | 2027 ms | 2026 ms | 6 ms | PASS |
| B. Data Space Control Plane | `GET /api/m2m/discover` | 200 | 4848 ms | 4845 ms | 2137 ms | PASS |
| B. Data Space Control Plane | `GET /api/m2m/offer` | 200 | 643 ms | 641 ms | 55 ms | PASS |

Success rate: 100% (4/4). Failure rate: 0% (0/4). Observed mean elapsed time: 2142.75 ms; median: 1540 ms; minimum: 643 ms; maximum: 4848 ms. Percentiles in `metrics-summary.json` are descriptive calculations over only four heterogeneous requests and must not be treated as a performance distribution.

## Skipped

| Scope | Reason |
|---|---|
| Data Space Agreement | No explicitly enabled, pre-existing contract reference and agreement credentials. |
| C. Sidecar Data Plane | No current resource-scoped `D443A_SIDECAR_BEARER`; no request was sent. |
| D. ACSM → Sidecar | No ACSM administrator session cookie and no active contract bound to the same ACSM process/session; no request was sent. |

No federation creation, publication, negotiation, PPU transition or elevated load was executed.

## Compatibility note

An earlier attempt in `../d443c-20261118-230625` is invalid for performance use. Java 24 was incompatible with the JMeter-bundled Groovy parser (`Unsupported class file major version 68`), so only two ACSM samples ran before the other groups aborted. The JMX now reads environment variables through the bundled BeanShell function; the valid rerun completed with zero JMeter log errors. The earlier directory is retained solely as diagnostic evidence.

## Credential hygiene

Credentials were inherited through the process environment, not passed in command-line arguments. Request/response headers and bodies were not saved. A post-run scan found no known credential patterns in the evidence directory.
