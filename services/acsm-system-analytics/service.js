import crypto from 'node:crypto';
import { calculateSystemAnalytics } from '../../lib/acsm/systemAnalyticsCore.mjs';
import { classifySystemAnalyticsTopic } from './contracts.js';

const digest = (topic, payload) => crypto.createHash('sha256').update(topic).update('\0').update(JSON.stringify(payload)).digest('hex');
const parse = (value) => typeof value === 'string' || Buffer.isBuffer(value)
  ? JSON.parse(value.toString()) : structuredClone(value);

export class SystemAnalyticsService {
  constructor({ readModel, resultStore, calculate = calculateSystemAnalytics, now = () => new Date() }) {
    this.readModel = readModel; this.resultStore = resultStore; this.calculate = calculate; this.now = now;
    this.processed = new Set(); this.latest = null; this.serial = Promise.resolve();
  }
  async recover() {
    await this.readModel.recover();
    const stored = await this.resultStore.load();
    // A persisted analytics result is a historical artifact, not proof that
    // its lifecycle population remains current after this process restarts.
    this.latest = null;
    this.processed = new Set(stored?.processedKeys || []);
    return this.snapshot();
  }
  async refresh() {
    const calculation = this.calculate(this.readModel.inputs());
    await this.readModel.replaceSystemHistory(calculation.systemHistory);
    this.latest = {
      calculatedAt: this.now().toISOString(), analytics: calculation.analytics,
      eligibility: this.readModel.eligibility(), freshness: 'current',
      provenance: { triggerKind: 'read-model-recovery' },
    };
    await this.resultStore.save({ latest: this.latest, processedKeys: [...this.processed] });
    return this.snapshot();
  }
  accept(message) {
    const operation = this.serial.then(() => this.#accept(message));
    this.serial = operation.catch(() => {});
    return operation;
  }
  async #accept({ topic, payload, qos = 1, retain = false }) {
    const kind = classifySystemAnalyticsTopic(topic);
    if (!kind) return { accepted: false, reason: 'unsupported_topic' };
    let parsed;
    try { parsed = parse(payload); } catch { return { accepted: false, reason: 'invalid_json' }; }
    const key = String(parsed.eventId || parsed.knowledgeId || parsed.recordId || digest(topic, parsed));
    if (this.processed.has(key)) return { accepted: false, duplicate: true };
    let ingestion;
    if (kind === 'oee') ingestion = await this.readModel.ingestOee(topic, parsed);
    else if (kind === 'status') ingestion = await this.readModel.ingestStatus(topic, parsed);
    else if (kind === 'cognitive') ingestion = await this.readModel.ingestCognitive(topic, parsed);
    else if (kind === 'lifecycle') ingestion = await this.readModel.ingestLifecycle(topic, parsed);
    else ingestion = await this.readModel.applyPpuTransition(parsed);
    if (!ingestion.accepted) return ingestion;

    const calculation = this.calculate(this.readModel.inputs());
    await this.readModel.replaceSystemHistory(calculation.systemHistory);
    this.latest = {
      calculatedAt: this.now().toISOString(), analytics: calculation.analytics,
      eligibility: this.readModel.eligibility(),
      freshness: 'current',
      provenance: { triggerTopic: topic, triggerKind: kind, cpsId: ingestion.cpsId, qos, retain, messageKey: key },
    };
    this.processed.add(key);
    while (this.processed.size > 5000) this.processed.delete(this.processed.values().next().value);
    await this.resultStore.save({ latest: this.latest, processedKeys: [...this.processed] });
    return { accepted: true, calculated: true, result: this.latest };
  }
  snapshot() { return structuredClone(this.latest); }
}
