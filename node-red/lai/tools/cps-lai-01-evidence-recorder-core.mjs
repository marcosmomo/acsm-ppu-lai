export const CPS_LAI_01_EVIDENCE_TAGS = Object.freeze([
  { tag: 'G1BG1', nodeId: 'ns=3;s="G1BG1"', semanticStatus: 'ENTRY_OR_EXIT_PENDING_PHYSICAL_CONFIRMATION' },
  { tag: 'G1BG2', nodeId: 'ns=3;s="G1BG2"', semanticStatus: 'MIDDLE_CANDIDATE_REQUIRES_RECONFIRMATION' },
  { tag: 'G1BG3', nodeId: 'ns=3;s="G1BG3"', semanticStatus: 'ENTRY_OR_EXIT_PENDING_PHYSICAL_CONFIRMATION' },
  { tag: 'C2BG1', nodeId: 'ns=3;s="C2BG1"', semanticStatus: 'SLIDE_RETRACTED_CANDIDATE_REQUIRES_RECONFIRMATION' },
  { tag: 'C2BG2', nodeId: 'ns=3;s="C2BG2"', semanticStatus: 'SLIDE_EXTENDED_CANDIDATE_REQUIRES_RECONFIRMATION' },
  { tag: 'C2BG3', nodeId: 'ns=3;s="C2BG3"', semanticStatus: 'MAGAZINE_SEMANTICS_PENDING_PHYSICAL_CONFIRMATION' },
]);

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;
const iso = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export function createCpsLai1EvidenceRecorder({ runId, writeLine, now = () => new Date() } = {}) {
  if (!RUN_ID.test(String(runId || ''))) throw new Error('runId must contain only letters, numbers, dot, underscore or hyphen.');
  if (typeof writeLine !== 'function') throw new TypeError('writeLine is required.');
  const byNodeId = new Map(CPS_LAI_01_EVIDENCE_TAGS.map((entry) => [entry.nodeId, entry]));
  const previous = new Map();
  let sequence = 0;
  let active = false;

  const record = async (value) => {
    sequence += 1;
    const entry = { schemaVersion: '1.0', runId, sequence, ...value };
    await writeLine(`${JSON.stringify(entry)}\n`);
    return entry;
  };

  return Object.freeze({
    async start(metadata = {}) {
      if (active) throw new Error('capture_already_started');
      active = true;
      return record({
        recordType: 'RUN_STARTED', localCapturedAt: iso(now()),
        source: 'CPS_LAI_01_OPCUA_READ_ONLY_EVIDENCE_RECORDER',
        physicalValidation: false,
        tags: CPS_LAI_01_EVIDENCE_TAGS,
        metadata,
      });
    },
    async accept({ nodeId, value, statusCode, sourceTimestamp = null, serverTimestamp = null } = {}) {
      if (!active) throw new Error('capture_not_started');
      const tag = byNodeId.get(String(nodeId || ''));
      if (!tag) return null;
      const normalizedStatus = String(statusCode?.name || statusCode || 'Unknown');
      const booleanValue = typeof value === 'boolean' ? value : null;
      const fingerprint = JSON.stringify([booleanValue, normalizedStatus]);
      const prior = previous.get(tag.tag);
      if (prior?.fingerprint === fingerprint) return null;
      previous.set(tag.tag, { fingerprint, value: booleanValue });
      return record({
        recordType: prior ? 'VALUE_CHANGED' : 'INITIAL_STATE',
        localCapturedAt: iso(now()), tag: tag.tag, nodeId: tag.nodeId,
        semanticStatus: tag.semanticStatus,
        value: booleanValue, previousValue: prior?.value ?? null,
        dataType: typeof value === 'boolean' ? 'Boolean' : typeof value,
        statusCode: normalizedStatus,
        goodQuality: /^Good(?:\b|\s|\()/i.test(normalizedStatus),
        sourceTimestamp: iso(sourceTimestamp), serverTimestamp: iso(serverTimestamp),
        source: 'OPC_UA_SUBSCRIPTION', physicalValidation: false,
      });
    },
    async stop(reason = 'operator_stop') {
      if (!active) return null;
      active = false;
      return record({
        recordType: 'RUN_ENDED', localCapturedAt: iso(now()), reason,
        observedInitialStates: [...previous.keys()].sort(),
        source: 'CPS_LAI_01_OPCUA_READ_ONLY_EVIDENCE_RECORDER',
        physicalValidation: false,
      });
    },
  });
}
