import crypto from 'node:crypto';
import {
  buildCognitiveHcmPayload,
  classifyCognitiveTimestamp,
  normalizeLocalIntelligencePayload,
  validateCognitiveEnvelope,
} from '../../lib/acsm/cognitiveKnowledgeIngestion.mjs';

const rawText = (payload) => Buffer.isBuffer(payload)
  ? payload.toString('utf8') : typeof payload === 'string' ? payload : JSON.stringify(payload);
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

export class CognitiveConsumerIngestion {
  constructor({ spool, postKnowledge, onError = () => {}, now = () => new Date() }) {
    this.spool = spool;
    this.postKnowledge = postKnowledge;
    this.onError = onError;
    this.now = now;
    this.draining = null;
    this.accepting = Promise.resolve();
  }

  accept(message) {
    const operation = this.accepting.then(() => this.#accept(message));
    this.accepting = operation.catch(() => {});
    return operation;
  }

  async #accept({ topic, payload, qos = null, retain = false, receivedAt = this.now() }) {
    const text = rawText(payload);
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (error) {
      const payloadDigest = sha256(text);
      const dedupeKey = sha256(`${topic}\n${payloadDigest}`);
      const entry = { dedupeKey, payloadDigest, topic, payload: text, qos, retain, receivedAt: new Date(receivedAt).toISOString() };
      await this.spool.reject(entry, ['invalid_json']);
      return { accepted: false, rejected: true, reason: 'invalid_json' };
    }
    const payloadDigest = sha256(stableStringify(parsed));
    const dedupeKey = sha256(`${topic}\n${payloadDigest}`);
    const baseEntry = {
      dedupeKey, payloadDigest, topic, payload: text, qos, retain,
      messageId: parsed.messageId || parsed.sourceMetadata?.messageId || parsed.provenance?.messageId || null,
      provenance: parsed.provenance || parsed.sourceMetadata || null,
      receivedAt: new Date(receivedAt).toISOString(),
    };
    try {
      const normalized = normalizeLocalIntelligencePayload(parsed, topic);
      const validation = validateCognitiveEnvelope(normalized, topic);
      if (!validation.valid) throw new Error(validation.reason);
      const completed = await this.spool.findCompleted?.(dedupeKey);
      if (completed) return { accepted: false, duplicate: true, reason: 'duplicate_confirmed', dedupeKey };
      const pending = (await this.spool.load()).find((entry) => entry.dedupeKey === dedupeKey);
      if (pending) return { accepted: true, duplicate: true, pending: true, dedupeKey };

      const latestCompleted = await this.spool.latestCompleted?.(validation.cpsId);
      const latestPending = (await this.spool.load())
        .filter((entry) => entry.cpsId === validation.cpsId)
        .sort((left, right) => Date.parse(right.sourceTimestamp) - Date.parse(left.sourceTimestamp))[0] || null;
      const latest = [latestCompleted, latestPending]
        .filter(Boolean)
        .sort((left, right) => Date.parse(right.sourceTimestamp) - Date.parse(left.sourceTimestamp))[0] || null;
      const temporal = classifyCognitiveTimestamp({
        incomingTimestamp: validation.timestamp,
        lastCognitiveTimestamp: latest?.sourceTimestamp,
      });
      if (temporal === 'stale') {
        await this.spool.reject(baseEntry, ['stale_cognitive_snapshot']);
        return { accepted: false, rejected: true, reason: 'stale_cognitive_snapshot' };
      }
      if (temporal === 'same_timestamp') {
        await this.spool.reject(baseEntry, ['cognitive_timestamp_conflict']);
        return { accepted: false, rejected: true, conflict: true, reason: 'cognitive_timestamp_conflict' };
      }
      const hcmPayload = buildCognitiveHcmPayload({ normalized, topic, baselineEvidence: normalized.evidence, now: this.now });
      const entry = {
        ...baseEntry, cpsId: validation.cpsId, sourceTimestamp: validation.timestamp,
        messageId: baseEntry.messageId || normalized.messageId || normalized.sourceMetadata?.messageId || null,
        provenance: normalized.provenance || normalized.sourceMetadata || baseEntry.provenance,
        hcmPayload,
      };
      const queued = await this.spool.enqueue(entry);
      void this.drain();
      return { accepted: true, duplicate: queued.duplicate, dedupeKey };
    } catch (error) {
      await this.spool.reject(baseEntry, [error.message || 'invalid_cognitive_envelope']);
      return { accepted: false, rejected: true, reason: error.message || 'invalid_cognitive_envelope' };
    }
  }

  async drain() {
    if (this.draining) return this.draining;
    this.draining = this.#drain().finally(() => { this.draining = null; });
    return this.draining;
  }

  async #drain() {
    for (const entry of await this.spool.load()) {
      try {
        if (await this.spool.findCompleted?.(entry.dedupeKey)) {
          await this.spool.acknowledge(entry.dedupeKey);
          continue;
        }
        const response = await this.postKnowledge(entry.hcmPayload);
        if (!response?.ok) {
          const error = new Error(response?.error || `HCM API returned HTTP ${response?.status || 'unknown'}.`);
          error.status = response?.status;
          throw error;
        }
        await this.spool.complete?.(entry);
        await this.spool.acknowledge(entry.dedupeKey);
      } catch (error) {
        this.onError(error, entry);
        if (Number(error?.status) >= 400 && Number(error?.status) < 500) {
          await this.spool.reject(entry, [`hcm_api_${error.status}`]);
          await this.spool.acknowledge(entry.dedupeKey);
          continue;
        }
        break;
      }
    }
  }
}

export const createHcmApiClient = ({ baseUrl, fetchImpl = fetch }) => async (payload) => {
  const response = await fetchImpl(`${baseUrl}/api/hcm/knowledge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, error: body?.error, body };
};
