import { createHash } from 'node:crypto';

const METRICS = ['availability', 'performance', 'quality', 'oee'];
const INPUT_CLASSES = new Set(['SYNTHETIC', 'PHYSICAL']);
const clone = (value) => value === undefined ? undefined : structuredClone(value);
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const round = (value) => Number(Number(value).toFixed(6));
const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const stddev = (values) => values.length < 2 ? 0 : Math.sqrt(mean(values.map((value) => (value - mean(values)) ** 2)));
const slope = (values) => {
  if (values.length < 2) return 0;
  const xMean = (values.length - 1) / 2;
  const yMean = mean(values);
  const numerator = values.reduce((sum, value, index) => sum + (index - xMean) * (value - yMean), 0);
  const denominator = values.reduce((sum, _value, index) => sum + (index - xMean) ** 2, 0);
  return denominator ? numerator / denominator : 0;
};
const fraction = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : null;
};
const classificationOf = (payload) => {
  const value = String(
    payload?.provenance?.classification ?? payload?.indicatorClass ?? payload?.evidenceClass ?? 'UNKNOWN'
  ).toUpperCase();
  return INPUT_CLASSES.has(value) ? value : 'UNKNOWN';
};
const inferred = (origin, timestamp, evidenceReferences) => ({
  classification: 'INFERRED', origin, timestamp, evidenceReferences: clone(evidenceReferences),
});

export const createCognitiveContract = ({ cpsId, station, profile = null }) => {
  const normalizedCpsId = String(cpsId).toLowerCase();
  const modelVersion = `${normalizedCpsId}-cognitive-v1`;
  const outputTopic = `acsm/${normalizedCpsId}/learning`;
  const inputTopics = Object.freeze(['oee', 'status', 'data', 'intervention'].map((kind) => `${normalizedCpsId}/${kind}`));
  if (profile && profile.cpsId !== normalizedCpsId) throw new Error('Cognitive profile and contract CPS identity must match.');
  return Object.freeze({ cpsId: normalizedCpsId, station, modelVersion, outputTopic, inputTopics, profile });
};

export const normalizeOeeEvidence = (contract, input) => {
  const payload = Buffer.isBuffer(input) ? JSON.parse(input.toString('utf8'))
    : typeof input === 'string' ? JSON.parse(input) : clone(input);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('OEE payload must be an object.');
  if (String(payload.cpsId || '').toLowerCase() !== contract.cpsId) throw new Error(`OEE payload must belong to ${contract.cpsId}.`);
  const timestamp = payload.timestamp ?? payload.ts;
  if (!Number.isFinite(Date.parse(String(timestamp)))) throw new Error('OEE payload requires a valid timestamp.');
  const block = payload.oee && typeof payload.oee === 'object' ? payload.oee : payload;
  const metrics = {
    availability: fraction(block.availability), performance: fraction(block.performance),
    quality: fraction(block.quality), oee: fraction(block.current ?? block.oee ?? block.value),
  };
  const classification = classificationOf(payload);
  const complete = Object.values(metrics).every((value) => value !== null);
  return {
    timestamp: new Date(timestamp).toISOString(), metrics, usable: complete && classification !== 'UNKNOWN',
    quality: complete ? classification === 'UNKNOWN' ? 'unqualified_provenance' : 'valid' : 'incomplete_indicators',
    provenance: {
      classification,
      source: clone(payload.provenance?.source ?? payload.source ?? null),
      reference: clone(payload.provenance?.reference ?? payload.reference ?? null),
      evidenceStatus: clone(payload.evidenceStatus ?? null),
      evidenceOrigin: clone(payload.provenance?.evidenceOrigin ?? payload.evidenceOrigin ?? null),
      physicalValidation: payload.provenance?.physicalValidation ?? payload.physicalValidation ?? null,
    },
  };
};

const summarize = (values) => {
  const temporalSlope = slope(values);
  const prior = values.slice(0, -1);
  const anomalyScore = prior.length >= 3
    ? clamp(Math.abs(values.at(-1) - mean(prior)) / Math.max(stddev(prior) * 3, 0.03)) : 0;
  return {
    current: round(values.at(-1)), mean: round(mean(values)), trendSlope: round(temporalSlope),
    trend: temporalSlope < -0.002 ? 'decreasing' : temporalSlope > 0.002 ? 'increasing' : 'stable',
    anomalyScore: round(anomalyScore),
  };
};

export class ExperimentalCognitiveAnalysis {
  constructor(contract, { minimumSamples = 5, maxSamples = 120, horizonSamples = 3, now = () => new Date() } = {}) {
    this.contract = contract;
    this.minimumSamples = minimumSamples;
    this.maxSamples = maxSamples;
    this.horizonSamples = horizonSamples;
    this.now = now;
    this.oeeEvidence = [];
    this.status = null;
    this.data = null;
    this.interventions = [];
  }

  ingest(topic, input) {
    const payload = Buffer.isBuffer(input) ? JSON.parse(input.toString('utf8'))
      : typeof input === 'string' ? JSON.parse(input) : clone(input);
    if (String(payload?.cpsId || '').toLowerCase() !== this.contract.cpsId) {
      throw new Error(`Input payload must belong to ${this.contract.cpsId}.`);
    }
    const suffix = topic.slice(this.contract.cpsId.length + 1);
    if (!this.contract.inputTopics.includes(topic)) throw new Error(`Unsupported cognitive input topic: ${topic}`);
    if (suffix === 'oee') this.oeeEvidence = [...this.oeeEvidence, normalizeOeeEvidence(this.contract, payload)].slice(-this.maxSamples);
    else if (suffix === 'status') this.status = payload;
    else if (suffix === 'data') this.data = payload;
    else if (suffix === 'intervention') this.interventions = [...this.interventions, payload].slice(-this.maxSamples);
    return this.analyze();
  }

  analyze() {
    const timestamp = this.now().toISOString();
    const usable = this.oeeEvidence.filter((entry) => entry.usable);
    const invalid = this.oeeEvidence.filter((entry) => !entry.usable);
    const ready = usable.length >= this.minimumSamples;
    const evidenceReferences = usable.map((entry) => ({
      timestamp: entry.timestamp, classification: entry.provenance.classification,
      source: entry.provenance.source, reference: entry.provenance.reference,
    }));
    const origin = `${this.contract.cpsId}-local-cognitive-service`;
    const provenance = inferred(origin, timestamp, evidenceReferences);
    const metrics = ready ? Object.fromEntries(METRICS.map((metric) => [metric, summarize(usable.map((entry) => entry.metrics[metric]))])) : {};
    const patterns = ready ? METRICS.flatMap((metric) => metrics[metric].trend === 'decreasing' ? [`${metric}_degradation`] : []) : [];
    const anomalyScore = ready ? Math.max(...METRICS.map((metric) => metrics[metric].anomalyScore)) : 0;
    const learning = {
      state: ready ? patterns.length ? 'degrading' : 'monitoring' : 'insufficient_evidence', ready,
      sampleCount: usable.length, rejectedSampleCount: invalid.length, minimumSamples: this.minimumSamples,
      metrics, patterns, dominantPattern: patterns[0] ?? (ready ? 'stable_operation' : null),
      anomalyScore, confidence: ready ? round(clamp(0.5 + Math.min(usable.length, 20) / 40)) : 0, provenance,
    };
    const predictionEnabled = this.contract.profile?.mechanisms?.prediction?.enabled !== false;
    let prediction = {
      state: 'not_generated',
      reason: !ready ? 'insufficient_qualified_evidence' : !predictionEnabled ? 'physical_target_unconfirmed' : null,
      confidence: 0,
      provenance,
    };
    if (ready && predictionEnabled) {
      const expected = Object.fromEntries(METRICS.map((metric) => {
        const values = usable.map((entry) => entry.metrics[metric]);
        return [metric, round(clamp(values.at(-1) + slope(values) * this.horizonSamples))];
      }));
      prediction = {
        state: 'generated', method: 'bounded-linear-trend', horizonSamples: this.horizonSamples,
        expected, confidence: learning.confidence, risk: expected.oee < 0.5 || anomalyScore >= 0.75 ? 'high' : expected.oee < 0.7 ? 'medium' : 'low', provenance,
      };
    }
    const current = usable.at(-1)?.metrics;
    const dominantLoss = ready ? ['availability', 'performance', 'quality'].sort((a, b) => current[a] - current[b])[0] : null;
    const reasoning = {
      state: ready ? 'available' : 'insufficient_evidence', dominantLoss,
      riskLevel: prediction.risk ?? 'unknown', anomalyDetected: ready && anomalyScore >= 0.75,
      observations: ready ? [`Dominant persisted OEE component loss: ${dominantLoss}.`] : [`${usable.length} of ${this.minimumSamples} qualified samples available.`],
      hypotheses: [], evidence: clone(evidenceReferences), provenance,
    };
    const recommendationEnabled = this.contract.profile?.mechanisms?.recommendation?.enabled !== false;
    const recommendation = ready && recommendationEnabled ? {
      state: 'generated', category: prediction.risk === 'low' ? 'continue_observation' : 'investigate_dominant_loss',
      recommendedAction: prediction.risk === 'low'
        ? 'Continue monitoring the persisted evidence window.'
        : `Investigate the persisted ${dominantLoss} loss with human review; no physical cause or command is inferred.`,
      rationale: `Based on ${usable.length} qualified ${usable.at(-1).provenance.classification} OEE samples.`,
      evidence: clone(evidenceReferences), execution: 'not_authorized', provenance,
    } : {
      state: 'not_generated', category: null, recommendedAction: 'NOT_AVAILABLE',
      rationale: !ready
        ? 'Qualified evidence is insufficient; no recommendation was generated.'
        : 'The physical target and evidence semantics are not confirmed; no physical recommendation was generated.',
      evidence: ready ? clone(evidenceReferences) : [], execution: 'not_applicable', provenance,
    };
    return {
      schemaVersion: '1.0', cpsId: this.contract.cpsId, station: this.contract.station,
      timestamp, modelVersion: this.contract.modelVersion, outputTopic: this.contract.outputTopic,
      learning, reasoning, prediction, recommendation,
      evidence: { references: evidenceReferences, rejected: invalid.map((entry) => ({ timestamp: entry.timestamp, reason: entry.quality })) },
      evidenceWindow: { from: usable[0]?.timestamp ?? null, to: usable.at(-1)?.timestamp ?? null, sampleCount: usable.length, minimumSamples: this.minimumSamples },
      sourceMetadata: {
        source: origin, inputTopics: this.contract.inputTopics, latestOeeProvenance: clone(usable.at(-1)?.provenance ?? null),
        measurementPolicy: 'Persisted inputs are preserved; cognitive outputs are INFERRED and never physical measurements.',
      },
      functionalImpact: { capability: this.contract.station, operationalAuthority: 'advisory_only' },
      cognitiveProfile: this.contract.profile ? {
        profileVersion: this.contract.profile.profileVersion,
        evidenceMapping: this.contract.profile.evidence.physicalMapping,
        predictionTarget: clone(this.contract.profile.predictiveTarget),
      } : null,
    };
  }
}

export class PublicationController {
  constructor() { this.lastFingerprint = null; }
  shouldPublish(envelope) {
    const fingerprint = createHash('sha256').update(JSON.stringify({
      learning: envelope.learning?.dominantPattern, risk: envelope.reasoning?.riskLevel,
      recommendation: envelope.recommendation?.category, evidenceTo: envelope.evidenceWindow?.to,
    })).digest('hex');
    if (fingerprint === this.lastFingerprint) return false;
    this.lastFingerprint = fingerprint;
    return true;
  }
}

export const createRuntime = ({ contract, envPrefix }) => {
  const loadConfig = (env = process.env) => ({
    enabled: String(env[`${envPrefix}_COGNITIVE_ENABLED`] || '').toLowerCase() === 'true',
    mqttUrl: env.MQTT_URL || 'mqtt://localhost:1883',
    clientId: env.MQTT_CLIENT_ID || `${contract.cpsId}-cognitive`,
    minimumSamples: Number(env.COGNITIVE_MINIMUM_SAMPLES || 5),
    maxSamples: Number(env.COGNITIVE_MAX_SAMPLES || 120),
    horizonSamples: Number(env.COGNITIVE_PREDICTION_HORIZON_SAMPLES || 3),
  });
  const startService = async (config = loadConfig(), dependencies = {}) => {
    if (!config.enabled) throw new Error(`${contract.cpsId} cognitive service is disabled by default.`);
    const mqttConnect = dependencies.mqttConnect || (await import('mqtt')).default.connect;
    const analysis = dependencies.analysis || new ExperimentalCognitiveAnalysis(contract, config);
    const publication = dependencies.publication || new PublicationController();
    const client = mqttConnect(config.mqttUrl, { clientId: config.clientId, clean: true });
    client.on('connect', () => client.subscribe([...contract.inputTopics], { qos: 1 }));
    client.on('message', (topic, payload) => {
      try {
        const envelope = analysis.ingest(topic, payload);
        if (topic === `${contract.cpsId}/oee` && publication.shouldPublish(envelope)) {
          client.publish(contract.outputTopic, JSON.stringify(envelope), { qos: 1, retain: false });
        }
      } catch (error) {
        dependencies.logger?.error?.(`[COGNITIVE_INPUT_REJECTED] ${error.message}`);
      }
    });
    return async () => new Promise((resolve) => client.end(false, {}, resolve));
  };
  return { loadConfig, startService };
};
