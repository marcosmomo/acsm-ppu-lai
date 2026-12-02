import fs from 'node:fs/promises';
import path from 'node:path';
import { getActiveAcsmConfig, keepManagedValue, normalizeCpsId } from './config.js';
import { CPSLAI1_LIFECYCLE_PHASES } from './cpsLifecycleMqtt.mjs';
import {
  normalizeLocalIntelligencePayload,
  shouldAcceptCognitiveSnapshot,
  validateCognitiveEnvelope,
} from './cognitiveKnowledgeIngestion.mjs';

const MAX_CPS_HISTORY = 500;
const MAX_SYSTEM_HISTORY = 500;
const clone = (value) => structuredClone(value);
const bounded = (items, limit) => items.length > limit ? items.slice(-limit) : items;
const normalizeTopic = (value) => String(value || '').replace(/^\/+|\/+$/g, '');
const timestampOf = (payload, fallback = null) => {
  const raw = payload?.timestamp ?? payload?.ts ?? payload?.generatedAt ?? payload?.publishedAt ?? payload?.occurredAt;
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = typeof raw === 'number' ? raw : Date.parse(raw);
  return Number.isFinite(value) ? value : fallback;
};
const iso = (timestamp) => new Date(timestamp).toISOString();
const lifecyclePhase = (value) => String(
  value?.lifecyclePhase ?? value?.lifecycle?.phase ?? value?.lifecycle?.currentPhase ?? value ?? ''
).trim().toLowerCase();
const operationMode = (value) => String(
  value?.operationalState ?? value?.operationMode ?? value?.state ?? value?.status ?? value ?? ''
).trim().toLowerCase();

export const ACSM_OPERATIONAL_READ_TOPICS = Object.freeze({
  cognitive: 'acsm/+/learning',
  oee: '+/oee',
  status: '+/status',
  lifecycle: 'acsm/cpslai1/lifecycle',
});
const VALID_PHASES = new Set(['plug', 'play', 'stop', 'maintenance', 'return', 'unplug']);
const confirmedPpuPhase = (payload) => {
  if (String(payload?.result || '').toUpperCase() !== 'COMPLETED') return null;
  const operation = String(payload?.operation || '').trim().toUpperCase();
  return ({ PLAY: 'play', RETURN: 'play', STOP: 'stop', MAINTENANCE: 'maintenance', PLUG: 'plug', UNPLUG: 'unplug' })[operation] || null;
};

export class JsonReadModelStore {
  constructor(file) { this.file = path.resolve(file); }
  async load() {
    try { return JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async save(value) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.tmp`;
    const handle = await fs.open(temporary, 'w');
    try { await handle.writeFile(`${JSON.stringify(value)}\n`); await handle.sync(); }
    finally { await handle.close(); }
    await fs.rename(temporary, this.file);
  }
}

export class AcsmOperationalReadModel {
  constructor({ activeAcsm = getActiveAcsmConfig(), persistence = null, now = Date.now } = {}) {
    this.activeAcsm = clone(activeAcsm);
    this.persistence = persistence;
    this.now = now;
    this.state = {
      registry: {}, playStates: {}, oeeState: {}, temporal: {},
      lifecycleEligibility: {},
      knowledgeStore: { cps: {}, system: { snapshots: [], learningHistory: [] } },
    };
    this.serial = Promise.resolve();
  }

  async recover() {
    const recovered = await this.persistence?.load?.();
    if (recovered?.registry && recovered?.knowledgeStore) {
      this.state = clone(recovered);
      this.state.lifecycleEligibility ||= {};
      for (const cpsId of Object.keys(this.state.registry)) {
        const evidence = this.state.registry[cpsId]?.lifecycleEvidence;
        if (evidence?.confirmed === true && VALID_PHASES.has(evidence.phase)) {
          this.state.playStates[cpsId] = evidence.phase;
          this.state.lifecycleEligibility[cpsId] = { eligible: evidence.phase === 'play', reason: evidence.phase === 'play' ? null : 'confirmed_phase_not_play' };
        } else {
          // Older snapshots may contain a phase copied from status/running. It
          // is not sufficient evidence of the current PPU lifecycle.
          this.state.playStates[cpsId] = null;
          this.state.lifecycleEligibility[cpsId] = { eligible: false, reason: 'no_confirmed_lifecycle_evidence' };
          const registry = this.state.registry[cpsId];
          registry.lifecyclePhase = null;
          registry.lifecycle = {};
        }
      }
    }
    return this.inputs();
  }

  persist() {
    if (!this.persistence?.save) return Promise.resolve();
    const operation = this.serial.then(() => this.persistence.save(this.state));
    this.serial = operation.catch(() => {});
    return operation;
  }

  acceptsCps(cpsId) {
    return Boolean(keepManagedValue(normalizeCpsId(cpsId), this.activeAcsm));
  }

  ensureCps(cpsId) {
    const id = normalizeCpsId(cpsId);
    if (!id || !this.acceptsCps(id)) return null;
    this.state.registry[id] ||= { id, cpsId: id, lifecycle: {}, operationalData: {} };
    this.state.knowledgeStore.cps[id] ||= {
      cpsId: id, cpsName: id, baseTopic: id, history: [], reasoningDocs: [], learningDocs: [],
    };
    this.state.temporal[id] ||= { oee: null, cognitive: null, status: null, ppuConfirmedAt: null };
    this.state.playStates[id] ??= null;
    this.state.lifecycleEligibility[id] ||= { eligible: false, reason: 'no_confirmed_lifecycle_evidence' };
    return id;
  }

  async registerCps(payload = {}) {
    const id = this.ensureCps(payload.cpsId || payload.id || payload.baseTopic);
    if (!id) return { accepted: false, reason: 'unmanaged_cps' };
    const timestamp = timestampOf(payload, this.now());
    const previous = this.state.temporal[id].registration;
    if (previous !== undefined && previous !== null && timestamp < previous) {
      return { accepted: false, reason: 'stale_registration' };
    }
    this.state.temporal[id].registration = timestamp;
    const registration = clone(payload);
    // Registration identifies membership; it does not confirm the current
    // lifecycle phase. Only the lifecycle contract below may establish it.
    delete registration.lifecyclePhase;
    delete registration.lifecycle;
    this.state.registry[id] = {
      ...this.state.registry[id], ...registration, id, cpsId: id,
      provenance: clone(payload.provenance || payload.sourceMetadata || null),
      registeredAt: iso(timestamp),
    };
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  async ingestOee(topic, payload = {}) {
    const normalizedTopic = normalizeTopic(topic);
    const id = this.ensureCps(payload.cpsId || normalizedTopic.split('/')[0]);
    if (!id || !normalizedTopic.endsWith('/oee')) return { accepted: false, reason: 'invalid_oee_contract' };
    const timestamp = timestampOf(payload);
    if (timestamp === null) return { accepted: false, reason: 'invalid_timestamp' };
    if (this.state.temporal[id].oee !== null && timestamp <= this.state.temporal[id].oee) {
      return { accepted: false, reason: 'stale_oee' };
    }
    const value = clone(payload.oee && typeof payload.oee === 'object' ? payload.oee : payload);
    const oee = {
      oee: value.oee ?? value.current ?? value.value ?? null,
      availability: value.availability ?? null,
      performance: value.performance ?? value.performanceAccumulated ?? null,
      quality: value.quality ?? null,
    };
    this.state.temporal[id].oee = timestamp;
    this.state.oeeState[id] = { ...oee, timestamp: iso(timestamp), provenance: clone(payload.provenance || payload.sourceMetadata || null) };
    this.appendKnowledgeSnapshot(id, { timestamp, oee, raw: payload });
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  async applyPpuTransition(payload = {}, { allowEqualTimestamp = false } = {}) {
    const id = this.ensureCps(payload.cpsId);
    const timestamp = timestampOf(payload);
    const phase = confirmedPpuPhase(payload);
    if (!id || !phase || timestamp === null) {
      return { accepted: false, reason: 'unconfirmed_ppu_transition' };
    }
    const temporal = this.state.temporal[id];
    if (temporal.ppuConfirmedAt !== null &&
        (timestamp < temporal.ppuConfirmedAt || (!allowEqualTimestamp && timestamp === temporal.ppuConfirmedAt))) {
      return { accepted: false, reason: 'stale_ppu_transition' };
    }
    temporal.ppuConfirmedAt = timestamp;
    temporal.status = Math.max(temporal.status ?? 0, timestamp);
    temporal.transitionId = payload.transitionId || payload.commandId || null;
    // Keep operational newState separate: only operation + COMPLETED above
    // supplies lifecycle-phase evidence; `running` alone never does.
    this.applyOperationalState(id, payload.newState, null, timestamp, payload);
    if (phase && (temporal.lifecycleConfirmedAt == null || timestamp >= temporal.lifecycleConfirmedAt)) {
      temporal.lifecycleConfirmedAt = timestamp;
      const registry = this.state.registry[id];
      registry.lifecyclePhase = phase;
      registry.lifecycle = { ...(registry.lifecycle || {}), phase, currentPhase: phase };
      registry.lifecycleEvidence = { confirmed: true, phase, timestamp: iso(timestamp), source: `${id}/ppu/events`, provenance: clone(payload) };
      this.state.playStates[id] = phase;
      this.state.lifecycleEligibility[id] = { eligible: phase === 'play', reason: phase === 'play' ? null : 'confirmed_phase_not_play' };
    }
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  async recoverPpuTransitions(events = []) {
    const createdAtOf = (entry) => Date.parse(entry?.createdAt || '') || 0;
    const ordered = [...events].sort((a, b) =>
      ((timestampOf(a?.payload || a) ?? 0) - (timestampOf(b?.payload || b) ?? 0)) ||
      (createdAtOf(a) - createdAtOf(b)
    ));
    const results = [];
    const seenEventIds = new Set();
    for (const entry of ordered) {
      const payload = entry?.payload || entry;
      if (payload?.eventId && seenEventIds.has(payload.eventId)) continue;
      if (payload?.eventId) seenEventIds.add(payload.eventId);
      results.push(await this.applyPpuTransition(payload, { allowEqualTimestamp: true }));
    }
    return results;
  }

  async ingestStatus(topic, payload = {}) {
    const normalizedTopic = normalizeTopic(topic);
    const id = this.ensureCps(payload.cpsId || normalizedTopic.split('/')[0]);
    if (!id || !normalizedTopic.endsWith('/status')) return { accepted: false, reason: 'invalid_status_contract' };
    const timestamp = timestampOf(payload);
    if (timestamp === null) return { accepted: false, reason: 'invalid_timestamp' };
    const temporal = this.state.temporal[id];
    if ((temporal.status !== null && timestamp <= temporal.status) ||
        (temporal.ppuConfirmedAt !== null && timestamp <= temporal.ppuConfirmedAt)) {
      return { accepted: false, reason: 'stale_status' };
    }
    temporal.status = timestamp;
    this.applyOperationalState(id, operationMode(payload), null, timestamp, payload);
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  applyOperationalState(id, state, phase, timestamp, source) {
    const registry = this.state.registry[id];
    if (state) {
      registry.operationalState = operationMode(state);
      registry.operationalData = { ...registry.operationalData, operationMode: operationMode(state) };
    }
    // Status lifecycleState and operationalState are retained as observations,
    // never promoted to confirmed PPU lifecycle phase.
    if (source?.lifecycleState !== undefined) registry.lifecycleState = String(source.lifecycleState);
    const observedPhase = lifecyclePhase(source);
    if (VALID_PHASES.has(observedPhase)) registry.observedLifecyclePhase = observedPhase;
    registry.statusProvenance = clone(source.provenance || source.sourceMetadata || null);
    registry.statusTimestamp = iso(timestamp);
  }

  async ingestLifecycle(topic, payload = {}) {
    const normalizedTopic = normalizeTopic(topic);
    if (normalizedTopic !== 'acsm/cpslai1/lifecycle' || String(payload.cpsId || '').toLowerCase() !== 'cpslai1') {
      return { accepted: false, reason: 'invalid_lifecycle_contract' };
    }
    const phase = String(payload.lifecyclePhase || '').trim().toLowerCase();
    const timestamp = timestampOf(payload);
    if (!CPSLAI1_LIFECYCLE_PHASES.has(phase) || timestamp === null || String(payload.source || '').toUpperCase() !== 'ACSM') {
      return { accepted: false, reason: 'unconfirmed_lifecycle_phase' };
    }
    const id = this.ensureCps('cpslai1');
    const temporal = this.state.temporal[id];
    if (temporal.lifecycleConfirmedAt != null && timestamp <= temporal.lifecycleConfirmedAt) {
      return { accepted: false, reason: 'stale_lifecycle_transition' };
    }
    temporal.lifecycleConfirmedAt = timestamp;
    const registry = this.state.registry[id];
    registry.lifecyclePhase = phase;
    registry.lifecycle = { ...(registry.lifecycle || {}), phase, currentPhase: phase };
    registry.lifecycleEvidence = { confirmed: true, phase, timestamp: iso(timestamp), source: 'acsm/cpslai1/lifecycle', provenance: clone(payload) };
    this.state.playStates[id] = phase;
    this.state.lifecycleEligibility[id] = { eligible: phase === 'play', reason: phase === 'play' ? null : 'confirmed_phase_not_play' };
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  eligibility() {
    return Object.fromEntries(Object.keys(this.state.registry).map((id) => [id, clone(
      this.state.lifecycleEligibility[id] || { eligible: false, reason: 'no_confirmed_lifecycle_evidence' }
    )]));
  }

  async ingestCognitive(topic, payload = {}) {
    const normalized = normalizeLocalIntelligencePayload(payload, topic);
    const validation = validateCognitiveEnvelope(normalized, topic);
    const id = this.ensureCps(normalized?.cpsId);
    if (!id || !validation.valid) return { accepted: false, reason: 'invalid_cognitive_contract' };
    const timestamp = timestampOf(normalized);
    if (timestamp === null || !shouldAcceptCognitiveSnapshot({
      incomingTimestamp: timestamp,
      lastCognitiveTimestamp: this.state.temporal[id].cognitive,
    })) return { accepted: false, reason: 'stale_cognitive' };
    this.state.temporal[id].cognitive = timestamp;
    this.appendKnowledgeSnapshot(id, {
      timestamp, learning: normalized.learning || null, reasoning: normalized.reasoning || null,
      oee: normalized.oee || this.state.oeeState[id] || null,
      provenance: clone(normalized.provenance || normalized.sourceMetadata || null), raw: normalized,
    });
    const entry = this.state.knowledgeStore.cps[id];
    if (normalized.learning) entry.learningDocs = bounded([...entry.learningDocs, { ts: timestamp, data: clone(normalized.learning) }], 100);
    if (normalized.reasoning) entry.reasoningDocs = bounded([...entry.reasoningDocs, { ts: timestamp, data: clone(normalized.reasoning) }], 100);
    await this.persist();
    return { accepted: true, cpsId: id };
  }

  appendKnowledgeSnapshot(id, value) {
    const registry = this.state.registry[id];
    const entry = this.state.knowledgeStore.cps[id];
    const snapshot = {
      ts: value.timestamp, cpsId: id, cpsName: entry.cpsName || id, baseTopic: entry.baseTopic || id,
      oee: clone(value.oee || this.state.oeeState[id] || null), learning: clone(value.learning || null),
      reasoning: clone(value.reasoning || null), operationalData: clone(registry.operationalData || null),
      globalState: { state: registry.operationalState || null }, lifecycle: clone(registry.lifecycle || null),
      lifecyclePhase: this.state.playStates[id] || null,
      provenance: clone(value.provenance || value.raw?.provenance || value.raw?.sourceMetadata || null),
      raw: clone(value.raw || null),
    };
    entry.history = bounded([...entry.history, snapshot], MAX_CPS_HISTORY);
  }

  replaceSystemHistory(systemHistory = {}) {
    this.state.knowledgeStore.system = {
      snapshots: bounded(clone(systemHistory.snapshots || []), MAX_SYSTEM_HISTORY),
      learningHistory: bounded(clone(systemHistory.learningHistory || []), MAX_SYSTEM_HISTORY),
    };
    return this.persist();
  }

  inputs() {
    return clone({
      knowledgeStore: this.state.knowledgeStore,
      registry: this.state.registry,
      playStates: this.state.playStates,
      lifecycleEligibility: this.eligibility(),
      oeeState: this.state.oeeState,
      systemHistory: this.state.knowledgeStore.system,
      activeAcsm: this.activeAcsm,
    });
  }
}
