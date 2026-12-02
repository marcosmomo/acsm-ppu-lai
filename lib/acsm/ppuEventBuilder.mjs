import { validateMessage, PPU_TOPIC } from '../../services/cps-lai-01-persistence/src/contracts.js';
import { createHash } from 'node:crypto';

const TARGET_CPS_IDS = new Set(['cpslai1', 'cpslai2', 'cpslai3']);

const normalizeCpsId = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

const cleanOptional = (value) => value === undefined ? null : value;
const stableToken = (value) => createHash('sha256').update(String(value)).digest('hex');
const EXECUTION_OPERATIONS = new Set(['PLAY', 'STOP', 'MAINTENANCE', 'RETURN']);

export function buildPpuEvent({
  eventId,
  correlationId = null,
  commandId = null,
  cpsId,
  operation,
  result,
  previousState = null,
  newState = null,
  occurredAt,
  actor = null,
  humanDecision = null,
  source = 'ACSM',
  evidence = {},
  episodeId = null,
} = {}) {
  const normalizedCpsId = normalizeCpsId(cpsId);
  if (!TARGET_CPS_IDS.has(normalizedCpsId)) {
    throw new Error('PPU event preparation is restricted to cpslai1, cpslai2 and cpslai3.');
  }

  const envelope = {
    schemaVersion: '1.0',
    eventId,
    correlationId: cleanOptional(correlationId),
    commandId: cleanOptional(commandId),
    cpsId: normalizedCpsId,
    operation,
    result,
    previousState: cleanOptional(previousState),
    newState: cleanOptional(newState),
    occurredAt,
    actor: cleanOptional(actor),
    humanDecision: cleanOptional(humanDecision),
    source,
    evidence: cleanOptional(evidence) ?? {},
    episodeId: cleanOptional(episodeId),
  };
  const validation = validateMessage(`${normalizedCpsId}/ppu/events`, envelope, normalizedCpsId);
  if (!validation.ok) {
    const error = new Error(`Invalid PPU event: ${validation.errors.join(',')}`);
    error.code = 'INVALID_PPU_EVENT';
    error.details = validation.errors;
    throw error;
  }
  return Object.freeze(envelope);
}

export function buildExecutionPpuEvent({
  cpsId, operation, result, transitionId, correlationId = null, commandId = null,
  previousState = null, newState = null, occurredAt,
  actor = { id: 'acsm1', type: 'SYSTEM' }, source = 'ACSM', evidence = {}, episodeId = null,
} = {}) {
  const normalizedOperation = String(operation || '').trim().toUpperCase();
  const normalizedResult = String(result || '').trim().toUpperCase();
  if (!EXECUTION_OPERATIONS.has(normalizedOperation)) {
    throw new Error('Execution PPU event must be PLAY, STOP, MAINTENANCE or RETURN.');
  }
  if (!['REQUESTED', 'ACKNOWLEDGED', 'COMPLETED', 'FAILED'].includes(normalizedResult)) {
    throw new Error('Execution PPU result is invalid.');
  }
  if (typeof transitionId !== 'string' || !transitionId.trim()) throw new Error('transitionId is required.');
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:${normalizedOperation.toLowerCase()}:${stableToken(transitionId)}:${normalizedResult.toLowerCase()}`,
    correlationId: correlationId || transitionId,
    commandId,
    cpsId,
    operation: normalizedOperation,
    result: normalizedResult,
    previousState,
    newState,
    occurredAt,
    actor,
    source,
    evidence: { transitionId, ...evidence },
    episodeId,
  });
}

export function buildPlugRequestedPpuEvent({ cpsId, plugEventId, plugCycleId, occurredAt, previousState = null, profile, aasId = null } = {}) {
  if (typeof plugEventId !== 'string' || !plugEventId.trim()) throw new Error('plugEventId is required.');
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:plug:${stableToken(plugEventId)}:requested`,
    correlationId: plugCycleId || null,
    cpsId,
    operation: 'PLUG',
    result: 'REQUESTED',
    previousState,
    newState: null,
    occurredAt,
    actor: { id: 'acsm1', type: 'SYSTEM' },
    source: 'ACSM',
    evidence: {
      plugEventId,
      plugCycleId: plugCycleId || null,
      governanceProfileId: profile?.profileId || null,
      governanceProfileVersion: profile?.profileVersion ?? null,
      aasId,
    },
  });
}

export function buildPlugOutcomePpuEvent({
  cpsId,
  plugEventId,
  plugCycleId = null,
  occurredAt,
  previousState = null,
  result,
  profile = null,
  aasId = null,
  failure = null,
} = {}) {
  const normalizedResult = String(result || '').trim().toUpperCase();
  if (!['COMPLETED', 'FAILED'].includes(normalizedResult)) {
    throw new Error('Plug outcome must be COMPLETED or FAILED.');
  }
  if (typeof plugEventId !== 'string' || !plugEventId.trim()) throw new Error('plugEventId is required.');
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:plug:${stableToken(plugEventId)}:${normalizedResult.toLowerCase()}`,
    correlationId: plugCycleId || null,
    cpsId,
    operation: 'PLUG',
    result: normalizedResult,
    previousState,
    newState: normalizedResult === 'COMPLETED' ? 'plug' : null,
    occurredAt,
    actor: { id: 'acsm1', type: 'SYSTEM' },
    source: 'ACSM',
    evidence: {
      plugEventId,
      plugCycleId: plugCycleId || null,
      governanceProfileId: profile?.profileId || null,
      governanceProfileVersion: profile?.profileVersion ?? null,
      aasId,
      ...(normalizedResult === 'FAILED' ? { failure } : {}),
    },
  });
}

export function buildUnplugRequestedPpuEvent({ cpsId, unplugEventId, plugCycleId, occurredAt, previousState = null, profile = null } = {}) {
  if (typeof unplugEventId !== 'string' || !unplugEventId.trim()) throw new Error('unplugEventId is required.');
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:unplug:${stableToken(unplugEventId)}:requested`,
    correlationId: plugCycleId || null,
    cpsId,
    operation: 'UNPLUG',
    result: 'REQUESTED',
    previousState,
    newState: null,
    occurredAt,
    actor: { id: 'acsm1', type: 'SYSTEM' },
    source: 'ACSM',
    evidence: {
      unplugEventId,
      plugCycleId: plugCycleId || null,
      plugEventId: profile?.plugEventId || null,
      profileId: profile?.profileId || null,
      governanceProfileId: profile?.profileId || null,
      governanceProfileVersion: profile?.profileVersion ?? null,
    },
  });
}

export function buildUnplugOutcomePpuEvent({
  cpsId,
  unplugEventId,
  plugCycleId = null,
  occurredAt,
  previousState = null,
  result,
  profile = null,
  failure = null,
} = {}) {
  const normalizedResult = String(result || '').trim().toUpperCase();
  if (!['COMPLETED', 'FAILED'].includes(normalizedResult)) {
    throw new Error('Unplug outcome must be COMPLETED or FAILED.');
  }
  if (typeof unplugEventId !== 'string' || !unplugEventId.trim()) throw new Error('unplugEventId is required.');
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:unplug:${stableToken(unplugEventId)}:${normalizedResult.toLowerCase()}`,
    correlationId: plugCycleId || null,
    cpsId,
    operation: 'UNPLUG',
    result: normalizedResult,
    previousState,
    newState: normalizedResult === 'COMPLETED' ? 'unplugged' : null,
    occurredAt,
    actor: { id: 'acsm1', type: 'SYSTEM' },
    source: 'ACSM',
    evidence: {
      unplugEventId,
      plugCycleId: plugCycleId || null,
      plugEventId: profile?.plugEventId || null,
      profileId: profile?.profileId || null,
      governanceProfileId: profile?.profileId || null,
      governanceProfileVersion: profile?.profileVersion ?? null,
      ...(normalizedResult === 'FAILED' ? { failure } : {}),
    },
  });
}

export function buildGovernanceDecisionPpuEvent({ cpsId, decision, decidedBy, decisionEvent, profile } = {}) {
  const normalizedDecision = String(decision || '').trim().toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(normalizedDecision)) {
    throw new Error('Governance decision must be APPROVED or REJECTED.');
  }
  const operation = normalizedDecision === 'APPROVED'
    ? 'GOVERNANCE_APPROVAL'
    : 'GOVERNANCE_REJECTION';
  return buildPpuEvent({
    eventId: `ppu:${normalizeCpsId(cpsId)}:governance:${decisionEvent?.id}:${normalizedDecision.toLowerCase()}`,
    correlationId: profile?.plugCycleId || null,
    cpsId,
    operation,
    result: 'GOVERNANCE_DECIDED',
    occurredAt: decisionEvent?.timestamp,
    actor: { id: decidedBy, type: 'HUMAN' },
    humanDecision: {
      decision: normalizedDecision,
      decidedBy,
      decidedAt: decisionEvent?.timestamp,
    },
    source: 'ACSM_GOVERNANCE',
    evidence: {
      governanceHistoryId: decisionEvent?.id || null,
      governanceProfileId: profile?.profileId || null,
      governanceProfileVersion: profile?.profileVersion ?? null,
      plugEventId: profile?.plugEventId || null,
      plugCycleId: profile?.plugCycleId || null,
    },
  });
}
