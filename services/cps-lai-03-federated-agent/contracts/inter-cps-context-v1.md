# Inter-CPS Context Contract 1.0.0 (experimental)

This contract describes a **declared** relation from a cognitive summary at CPS-LAI-02 (Joining Station) to a downstream observation at CPS-LAI-03 (Sorting Station). It is not a Data Space contract, a real production record, proof of physical flow, or authorization to influence an operation.

The normative shape is `inter-cps-context-v1.schema.json`. The isolated synthetic evaluator accepts only fixtures explicitly marked `SYNTHETIC`; it never changes or feeds the real N2 capture/evaluator.

## Field status

| Field(s) | Status | Reason |
| --- | --- | --- |
| `contractVersion`, `sourceCps`, `targetCps`, `knowledgeType`, `timestamps`, `provenance`, `evidenceReferences`, `dataClassification`, `physicalValidationStatus` | Required | Envelope identity, traceability and data-quality guardrails. |
| `sourceStation`, `targetStation` | Required, physical confirmation pending | AAS declarations identify the named stations; they do not by themselves establish the actual route of a physical workpiece. |
| `workpieceId`, source `operationId`, `relatedOperation`, paired `observations` | Required to evaluate correlation; pending LAI confirmation | The two observations must identify the same workpiece and an explicitly related source/target operation. Current captured records have no such values. |
| `semanticReference` | Optional, pending | Leave `null` until an approved semantic identifier and mapping are evidenced. Do not assign an ECLASS IRDI by inference. |
| `provenance.contractRef`, `provenance.providerAssetId` | Optional for synthetic fixture; required/derived from authorized evidence before any federated real use | Synthetic testing has no real contract or provider asset. Never accept arbitrary values as authorization. |

`relationshipType: upstream_context_for`, `relevancePurpose: sorting_classification_context`, and `knowledgeType: COGNITIVE_OEE_SUMMARY` are proposed vocabulary used only to exercise the isolated fixture evaluator. Their presence in a real record would be a producer declaration, not proof that the relationship is physically or semantically correct.

## Correlation and time rules

The source observation, target observation, and top-level `workpieceId` must agree exactly. The source `operationId` must match the related-operation origin; its target operation must match the target observation. The synthetic test policy requires `originAt <= sourceObservedAt <= targetObservedAt` and accepts a maximum source-to-target interval supplied by the test (five minutes in current fixtures). The interval is a test parameter, **not** a validated production tolerance.

The OEE summary requires the shared finite metric names `availability`, `performance`, `quality`, and `oee`, plus ready learning and available/generated reasoning, prediction, and recommendation states. Shared names do not establish that metrics have identical physical interpretation or relevance to item classification.

`semanticReference: null` is intentional in the current fixtures. `physicalValidationStatus` remains `PENDING_LAI_CONFIRMATION`. A synthetic match is reported as `SYNTHETIC_RELATION_MATCH`, never as accepted real N2 context.
