# CPS-LAI-02/03 — Physical Operational Integration V1

## Status

**IMPLEMENTED FOR CONTROLLED MANUAL VALIDATION; NOT DEPLOYED.** The versioned consolidated adapters are available at:

- `node-red/lai/flows/cps-lai-02-operational-physical-v1.json`
- `node-red/lai/flows/cps-lai-03-operational-physical-v1.json`

Each delivery tab is disabled. Each contains one enabled read-only `OpcUa-Client` node (the other legacy clients remain explicitly disabled for rollback), a single in-flight `readmultiple` acquisition path, and a closed manual collection gate. No service was started and no flow was deployed.

## Integration decisions

- Reused each CPS's validated physical binding list and acquisition/normalization pipeline. The Joining flow combines its 12 qualified physical signals with seven operational mode/init markers; Sorting combines its 13 observable signals with four mode/init markers. No NodeId was inferred from the other CPS.
- Reused the existing OPC UA endpoint configurations: CPS-LAI-02 `opc.tcp://192.168.1.20:4840`; CPS-LAI-03 `opc.tcp://192.168.1.30:4840`.
- Preserved the original operational MQTT producers/topics and added a single physical batch producer per CPS at `cpslaiN/physical/batch`. The shared Physical OEE/Health adapter remains the producer of derived `physical/data`, `physical/status`, `physical/oee`, and `physical/health` topics; no adapter in this delivery publishes those derived topics.
- The physical persistence consumers remain separately gated by `CPSLAI2_MONGODB_PHYSICAL_ENABLED=false` / `CPSLAI3_MONGODB_PHYSICAL_ENABLED=false` defaults. Raw physical snapshots are routed only to `physical_validation_records`; they are not inserted as raw batches into `operational_records`.
- The delivery flows preserve the qualified acquisition interval defaults of 1,000 ms for Joining and 500 ms for Sorting. Collection starts only via manual controls. `ALLOW_OPCUA_WRITES=false`; no Write, Call, or PLC actuation node was added.
- The three operational reference exports and CPS-LAI-01 were not modified by this delivery.

## Essential checks

- Both files parse as JSON; Function-node bodies compile with Node.js `Function` construction.
- Unique node IDs and all wired references resolve.
- Each tab starts disabled; each flow has one enabled OPC UA client and its client endpoint resolves to the expected CPS endpoint.
- Manual experiment, interval, start, stop, and baseline controls have no automatic repeat/cron/once trigger.
- Physical batch topic and cadence defaults match the CPS-specific contracts above. No Write/Call node was found.
- Existing focused tests remain: six Physical OEE/Health tests and three persistence/contract tests passed when run individually. No full historical replay was rerun.
- No PLC access, Node-RED Deploy, MQTT publish, MongoDB connection, migration, or service startup was performed.

## Manual activation and rollback

1. Export/back up the currently installed operational tab and note its tab/node IDs and broker/endpoint config references.
2. Select only the CPS being validated. Disable only that CPS's previous operational adapter tab; do not disable CPS-LAI-01 or the other CPS.
3. Import the matching versioned flow. Resolve/reuse the existing CPS OPC UA endpoint and MQTT broker configuration nodes rather than creating duplicate configurations. Keep the imported tab disabled while checking the configuration.
4. Ensure the shared Physical OEE/Health flow is present once and enabled only if its downstream contracts are being validated. Keep the corresponding physical MongoDB persistence flag false unless persistence is intentionally part of the separately approved test.
5. Enable the new CPS tab manually. Set experiment ID, retain the delivered interval (1,000 ms Joining / 500 ms Sorting), then press Start. Verify OPC UA Good reads, `cpslaiN/physical/batch`, and the single derived-topic producer before conducting the physical observation.
6. Stop collection after the observation. If validation fails, disable the new tab and re-enable the backed-up previous adapter; never run both adapters simultaneously.

Do not activate both CPS flows simultaneously unless the lab explicitly plans that test. Flows were prepared for manual import only; runtime behavior still requires controlled on-site validation.
