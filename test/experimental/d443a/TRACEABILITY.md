# D4.43A traceability matrix

This matrix records what is implemented in the repository. “Evidence” identifies the automated artifact; it is not a claim that a live environment has passed.

| Requirement | Test action | Real endpoint / mechanism | Evidence | Metric |
|---|---|---|---|---|
| MES order input | Confirm write is rejected; load identifiable fixture; read provider | `GET /api/v1/production-orders`; non-GET is 405 in `services/mes-lai-01/src/handler.js` | `production-order.json`, Playwright `mes-order-write-denied` and `mes-orders-read` | MES API elapsed/status |
| Federation inventory | List/create/join only in authorized live setup | Data Space `GET/POST /api/m2m/federations`, `GET /api/m2m/memberships`, `POST /api/m2m/federations/{id}/members`; ACSM facade `/api/data-space/federation-management` | MOCK inventory; live writes blocked by default | control-plane elapsed/status |
| Selective publication | Verify selected resource list | Data Space `GET /api/m2m/discover`; registration `POST /api/m2m/register`; additional federation resource `PATCH /api/m2m/federations/{id}/members` | discovery/offer assertions | control-plane elapsed/status |
| Discovery by functionality/federation | Query each fixture capability | `GET /api/m2m/discover`; ACSM `/api/data-space/federated/search` and `/discover` | three discovery assertions | control-plane elapsed/status |
| Official offer | Read offer for discovered asset | `GET /api/m2m/offer`; ACSM `/api/data-space/federated/offer` | offer contains `operational` | control-plane elapsed/status |
| Negotiate as MES | POST with `consumerIdentity=mes-lai-01` | `POST /api/m2m/negotiate`; ACSM `/api/data-space/federated/contract` | sanitized contract evidence | negotiation elapsed/status |
| Agreement/token delivery | Query agreement and assert Sidecar delivery flag | `GET /api/m2m/agreement` | consumer identity, permissions and delivery flag | agreement elapsed/status |
| Consume CPS 1–3 | Direct Sidecar and ACSM backend paths | `GET /api/proxy/{equipmentSlug}/{resourceId}`; `GET /api/data-space/federated/consume/{resource}` | response identifies CPS/resource/data plane | direct and ACSM path elapsed/status |
| PPU Plug and Unplug | Execute isolated simulated transitions | `POST /api/acsm/plug` with `lifecycleTransition`; UI uses lifecycle context | MOCK transition evidence; live actions not run | phase wall time/status |
| Human approval | Verify Play is denied, then approve separately | `POST /api/governance/cps/{cpsId}/approve`; gate `/play-gate` | blocked-before-approval + approval evidence | governance elapsed/status |
| Play | Execute after approval | UI/context plus `POST /api/governance/cps/{cpsId}/play-gate`; state API `GET/POST /api/acsm/play` | MOCK state transition | PPU elapsed/status |
| Stop/Maintenance/Return | Simulate state commands in MOCK | MQTT/UI operations emitted by `context/CPSContext.js`; no standalone ACSM REST endpoint exists | MOCK transitions only | phase wall time/status |
| Public discovery ≠ data access | Discover then read without token | public control-plane discovery; Sidecar proxy | 200 discovery followed by 401 data | status/error rate |
| Invalid/expired/scope/federation controls | Send negative requests | Sidecar proxy contract enforcement | 401/401/403/403 assertions | status/error rate |
| Distinct identities | Assert MES consumer, CPS provider IDs, ACSM route component | implemented identities in MES and federated access modules | sanitized identities/contracts | evidence field, not inferred metric |
| Secret hygiene | Disable trace/HAR/video; sanitize attachments/results | Playwright config + sanitizer; JMeter excludes headers/bodies | unit test + sanitized artifacts | N/A |

## Automation limits

- Stop, Maintenance and Return have no independent ACSM REST routes in the inspected implementation. They are UI/context/MQTT operations and are therefore simulated only in MOCK until an isolated authorized runtime is available.
- The repository does not contain `M2M-API-versão0911.md` or `Cenario2-carga.jmx`; exact diff against those files cannot be produced. The paths above come from current code and repository documentation.
- The current MES does not accept a production-order write. The fixture is input evidence only and never changes MES data.
- Live federation creation/join/publication/negotiation is intentionally absent from automatic execution. It requires owner authorization and pre-provisioned experimental identities.
- Implemented tests demonstrate testability, not sovereignty or security. Conclusions require observed, reviewed live evidence.
