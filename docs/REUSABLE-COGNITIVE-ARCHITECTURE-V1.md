# Reusable Cognitive Architecture v1

## Scope and safety

This increment prepares reusable, CPS-scoped cognitive configuration without replacing the validated CPS-LAI-01 service. CPS-LAI-02 and CPS-LAI-03 remain disabled by default. No PLC, OPC UA, MQTT broker, Node-RED runtime, MongoDB instance, checkpoint, HCM store, governance profile, replay artifact, or Data Space resource was accessed or modified during implementation.

## Architecture diagnosis

The advanced CPS-LAI-01 chain is the functional reference. Its temporal validation, freshness, deduplication, model versioning, checkpoint recovery, evidence references, deviation assessment, forecast evaluation, recommendation traceability, selective governance, human review, replay isolation, and systemic HCM contracts are reusable concepts. Its Entry/Middle/Exit sequence, physical variables, cycle qualification, learned reference, predictive target, topics, model identifiers, and checkpoint location are CPS-LAI-01 specializations and remain unchanged.

The repository already contained an experimental common analytical runtime and disabled wrappers for CPS-LAI-02 and CPS-LAI-03. This increment binds that runtime to explicit cognitive profiles and prevents an analytical OEE trend from being mistaken for a physically validated prediction or recommendation.

## Reuse and specialization matrix

| Mechanism | Shared mechanism | CPS specialization | Current decision |
| --- | --- | --- | --- |
| Identity and provenance | Contract validation and inferred-output provenance | CPS ID, capability, AAS | Shared contract, profile-bound |
| Temporal evidence | Timestamp validation, ordered windows, freshness concept | Qualified process sequence | Shared only after CPS-specific qualification |
| Learning | Incremental acquisition, descriptive statistics, references, versioning | Variables and independent learned state | Implemented analytically; no cross-CPS transfer |
| Reasoning | Evidence/reference comparison and deviation description | Semantically comparable variables | Implemented analytically; no mechanical diagnosis |
| Prediction | Windowing, forecast/evaluation pattern | Physical target, mode, baseline, error metric | CPS-LAI-01 preserved; disabled for 02/03 |
| Recommendation | Evidence-bounded advisory contract | Applicable rules and physical meaning | CPS-LAI-01 preserved; disabled for 02/03 |
| Checkpoint | Envelope, checksum, recovery validation | Path and knowledge namespace | Reusable isolated contract added; no real checkpoint written |
| Governance | Existing policy/version/decision mechanisms | Declared governable action and policy | Reused as advisory declaration only |
| Human review | Existing multi-CPS review contracts | CPS/recommendation identity | Reusable; no artificial reviews created |
| HCM | Existing systemic multi-CPS memory | Origin CPS, modality and provenance | Compatible; no episodes created or promoted |
| Historical replay | Snapshot/hash/order/no-look-ahead concepts | CPS evidence adapter and isolated checkpoint | Infrastructure reusable; all replays disabled here |
| Physical Analytics | Existing dashboard shell | Capability/readiness presentation | CPS-LAI-01 preserved; readiness view added for 02/03 |

## Evidence inventory

| CPS | Declared capability | Confirmed repository evidence | Unconfirmed or insufficient evidence | Cognitive status |
| --- | --- | --- | --- | --- |
| CPS-LAI-01 | Material Distribution | Entry/Middle/Exit qualified sequence; existing Health, Learning, Reasoning, Prediction and Recommendation artifacts | No new field validation required by this increment | Reference behavior preserved |
| CPS-LAI-02 | Joining | AAS/capability, lifecycle/persistence contracts, structural OperatingMode binding, synthetic/demo OEE envelope support | Piece positioning; joining ready/active/completed/error; force; pressure; process sequence; completion criterion; physical Health evidence; production counts; predictive target | Learning/Reasoning analytical only; physical Health/Prediction/Recommendation disabled |
| CPS-LAI-03 | Sorting | AAS/capability, lifecycle/persistence contracts, structurally available mode markers in inactive read-only flow, synthetic/demo OEE envelope support | Entry/exit semantics; sorting ready/active/completed/error; classification result/destination/threshold; process sequence; completion criterion; measured quality; predictive target | Learning/Reasoning analytical only; physical Health/Prediction/Recommendation disabled |

The repository contains synthetic OEE/Health demonstrations for CPS-LAI-02/03. They remain synthetic and are not evidence of physical production quality, mechanical integrity, or qualified operations. Existing validation/discovery Node-RED flows are inactive artifacts and were not changed or executed.

MongoDB persistence and query APIs exist for CPS-LAI-02/03, but a local database connection was deliberately not opened. Repository configuration alone cannot establish record count, record types, or acquisition periods. Those values therefore remain `NOT_VERIFIED` until an explicitly authorized read-only local query is performed.

## Profiles and execution

- `cpslai1`: reference existing implementation; validated sequence and predictive modes preserved.
- `cpslai2`: Joining profile, independent topics/namespace/checkpoint path, disabled by default, physical mapping and target unconfirmed.
- `cpslai3`: Sorting profile, independent topics/namespace/checkpoint path, disabled by default, physical mapping and target unconfirmed.

All runtime plans declare no command publication, no automatic HCM promotion, and no Data Space publication. Governable actions (`ADJUST_TRANSPORT_SPEED`, `ADJUST_JOINING_FORCE`, `ADJUST_SORTING_THRESHOLD`) remain declarations, not proof of physical actuation availability.

## Recommended next validation for CPS-LAI-02

At the LAI, use the existing supervised read-only validation flow with an explicit experiment identifier. Confirm OPC UA datatype, quality, freshness, timestamps and physical correlation for piece positioning and joining phase markers. Establish an observable operation-completion criterion before defining Health qualification or a predictive target. Then collect a small immutable evidence snapshot, document provenance, and validate the profile adapter offline. Do not enable Prediction, Recommendation, governance binding, or any command topic until that evidence is reviewed.
