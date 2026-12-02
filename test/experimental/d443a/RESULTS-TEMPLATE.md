# D4.43A execution report

- Execution ID:
- Mode: MOCK / CONTROLLED_LIVE
- Date/time and timezone:
- Operators/reviewers:
- Git commit and dirty-worktree note:
- Authorized federation/assets/resources:
- Network path description:

## Outcome

Record PASS/FAIL/NOT RUN per phase. Do not equate implementation with demonstrated sovereignty/security.

| Phase/control | Outcome | Evidence reference | Limitation |
|---|---|---|---|
| MES fixture/read-only behavior | | | |
| Discovery/Offer | | | |
| Negotiate/Agreement | | | |
| Sidecar token delivery | | | |
| CPS-LAI-01/02/03 consumption | | | |
| Human governance and PPU | | | |
| Negative security controls | | | |

## Metrics

For each component/operation include samples, mean, median, p90/p95/p99, min/max, throughput, error rate and duration. Mark fewer than 30 samples exploratory. Keep browser, ACSM API, Data Space, Sidecar and CPS-origin measurements separate. Record `latencyMs` only when the measurement source provides it.

## Direct Sidecar versus ACSM → Sidecar

Confirm identical resource, payload volume, thread/loop count and network conditions before comparing. If those conditions differ, report separate observations and do not label the delta “ACSM overhead”.

## Sanitization review

- [ ] No Bearer/token/secret in HTML, JSON, screenshot, CSV or logs.
- [ ] Contract references are hashed or otherwise sanitized.
- [ ] No trace, HAR or video containing credentials.
- [ ] No destructive cleanup was executed.
