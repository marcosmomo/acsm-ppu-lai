import mqtt from 'mqtt';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CognitiveAnalysis } from './cognitiveAnalysis.js';
import { INPUT_TOPICS, OUTPUT_TOPIC, PHYSICAL_LEARNING_INPUT_TOPICS, PHYSICAL_REASONING_TOPIC, PHYSICAL_PREDICTION_TOPIC, PHYSICAL_RECOMMENDATION_TOPIC, parseMqttPayload } from './contracts.js';
import { readPhysicalLearningCheckpoint, writePhysicalLearningCheckpoint } from './checkpointStore.js';
import { PhysicalLearningModel } from './physicalLearning.js';
import { PhysicalReasoningEngine } from './physicalReasoning.js';
import { PhysicalPredictionEngine } from './physicalPrediction.js';
import { PhysicalRecommendationEngine } from './physicalRecommendation.js';

const enabled = (value) => String(value || '').trim().toLowerCase() === 'true';
const boundedInteger = (value, fallback, min, max) => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(parsed, max)) : fallback;
};
const boundedNumber = (value, fallback, min, max) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(parsed, max)) : fallback;
};
const SERVICE_DIRECTORY = dirname(fileURLToPath(import.meta.url));

export function loadConfig(env = process.env) {
  return {
    enabled: enabled(env.CPSLAI1_COGNITIVE_ENABLED),
    mqttUrl: env.MQTT_URL || 'mqtt://127.0.0.1:1885',
    mqttUsername: env.MQTT_USERNAME || undefined,
    mqttPassword: env.MQTT_PASSWORD || undefined,
    clientId: env.MQTT_CLIENT_ID || 'cpslai1-cognitive',
    minimumSamples: Number(env.COGNITIVE_MINIMUM_SAMPLES || 5),
    maxSamples: Number(env.COGNITIVE_MAX_SAMPLES || 30),
    bucketMs: Number(env.COGNITIVE_OBSERVATION_WINDOW_MS || 60000),
    horizonMs: Number(env.COGNITIVE_PREDICTION_HORIZON_MS || 300000),
    publicationIntervalMs: Number(env.COGNITIVE_PUBLICATION_INTERVAL_MS || 30000),
    hysteresisConfirmations: Number(env.COGNITIVE_HYSTERESIS_CONFIRMATIONS || 2),
    historyBaseUrl: String(env.CPSLAI1_HISTORY_BASE_URL || '').replace(/\/$/, ''),
    physicalLearningEnabled: enabled(env.CPSLAI1_PHYSICAL_LEARNING_ENABLED),
    physicalReasoningEnabled: enabled(env.CPSLAI1_PHYSICAL_REASONING_ENABLED),
    physicalPredictionEnabled: enabled(env.CPSLAI1_PHYSICAL_PREDICTION_ENABLED),
    physicalRecommendationEnabled: enabled(env.CPSLAI1_PHYSICAL_RECOMMENDATION_ENABLED),
    physicalMqttUrl: env.CPSLAI1_PHYSICAL_MQTT_URL || 'mqtt://127.0.0.1:1883',
    queryApiUrl: env.CPSLAI1_QUERY_API_URL || 'http://127.0.0.1:3101/api/v1/operational',
    queryApiToken: env.CPSLAI1_QUERY_API_TOKEN || '',
    historyHours: boundedInteger(env.CPSLAI1_LEARNING_HISTORY_HOURS, 1, 1, 168),
    historyMaxPages: boundedInteger(env.CPSLAI1_LEARNING_HISTORY_MAX_PAGES, 100, 1, 500),
    historyPageSize: boundedInteger(env.CPSLAI1_LEARNING_HISTORY_PAGE_SIZE, 100, 1, 100),
    maxPhysicalLearningRecords: boundedInteger(env.CPSLAI1_LEARNING_MAX_RECORDS, 50000, 100, 200000),
    maxBootstrapBuffer: boundedInteger(env.CPSLAI1_LEARNING_BOOTSTRAP_BUFFER, 20000, 100, 100000),
    checkpointPath: env.CPSLAI1_LEARNING_CHECKPOINT_PATH || join(SERVICE_DIRECTORY, 'data', 'physical-learning-v1.checkpoint.json'),
    checkpointOverlapMs: boundedInteger(env.CPSLAI1_LEARNING_CHECKPOINT_OVERLAP_MS, 300000, 0, 3600000),
    physicalLearningHeartbeatMs: boundedInteger(env.CPSLAI1_LEARNING_HEARTBEAT_MS, 30000, 5000, 300000),
    reasoningMinimumReferenceSamples: boundedInteger(env.CPSLAI1_REASONING_MIN_REFERENCE_SAMPLES, 5, 2, 1000),
    reasoningZScoreThreshold: boundedNumber(env.CPSLAI1_REASONING_Z_THRESHOLD, 2, 1, 10),
    reasoningCommunicationTimeoutMs: boundedInteger(env.CPSLAI1_REASONING_COMMUNICATION_TIMEOUT_MS, 5000, 1000, 300000),
    predictionMinimumCycleSamples: boundedInteger(env.CPSLAI1_PREDICTION_MIN_CYCLE_SAMPLES, 5, 3, 1000),
    predictionCycleWindowSize: boundedInteger(env.CPSLAI1_PREDICTION_CYCLE_WINDOW_SIZE, 10, 5, 100),
  };
}

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rounded = (value) => Number.isFinite(value) ? Number(value.toFixed(3)) : value;

export function semanticFingerprint(envelope) {
  return hash({
    patterns: [...(envelope.learning?.patterns || [])].sort(),
    dominantPattern: envelope.learning?.dominantPattern ?? null,
    risk: envelope.reasoning?.riskLevel ?? null,
    dominantLoss: envelope.reasoning?.dominantLoss ?? null,
    recommendation: envelope.recommendation?.category ?? envelope.recommendation?.text ?? null,
  });
}

function contentFingerprint(envelope) {
  return hash({
    semantic: semanticFingerprint(envelope),
    indicators: Object.fromEntries(Object.entries(envelope.sourceMetadata?.latestIndicators || {}).map(([key, value]) => [key, rounded(value)])),
    prediction: Object.fromEntries(Object.entries(envelope.prediction?.expected || {}).map(([key, value]) => [key, rounded(value)])),
  });
}

export class PublicationController {
  constructor({ minimumIntervalMs = 30000 } = {}) { this.minimumIntervalMs = minimumIntervalMs; this.lastPublishedAt = null; this.lastSemantic = null; this.lastContent = null; }
  shouldPublish(envelope, nowMs = Date.now()) {
    const semantic = semanticFingerprint(envelope); const content = contentFingerprint(envelope);
    if (this.lastPublishedAt === null) return this.accept(semantic, content, nowMs, 'baseline');
    if (semantic !== this.lastSemantic) return this.accept(semantic, content, nowMs, 'significant_change');
    if (content === this.lastContent) return { publish: false, reason: 'semantic_duplicate', semanticFingerprint: semantic };
    if (nowMs - this.lastPublishedAt < this.minimumIntervalMs) return { publish: false, reason: 'minimum_interval', semanticFingerprint: semantic };
    return this.accept(semantic, content, nowMs, 'interval_elapsed');
  }
  accept(semantic, content, nowMs, reason) { this.lastSemantic = semantic; this.lastContent = content; this.lastPublishedAt = nowMs; return { publish: true, reason, semanticFingerprint: semantic }; }
}

async function readHistory(config, kind) {
  if (!config.historyBaseUrl) return [];
  const response = await fetch(`${config.historyBaseUrl}/v1/history/${kind}?limit=${config.maxSamples}`);
  if (!response.ok) throw new Error(`History ${kind} returned HTTP ${response.status}.`);
  const body = await response.json();
  return Array.isArray(body.items) ? [...body.items].reverse() : [];
}

export async function preloadHistory(analysis, config) {
  const [oee, ppu] = await Promise.all([readHistory(config, 'oee'), readHistory(config, 'ppu')]);
  for (const event of ppu) {
    const payload = event.payload_json && typeof event.payload_json === 'string' ? JSON.parse(event.payload_json) : event.payload_json || event;
    if (payload?.cpsId === 'cpslai1') analysis.ingestPpuEvent(payload);
  }
  for (const row of oee) {
    const payload = row.payload_json && typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json;
    if (payload?.cpsId === 'cpslai1') analysis.ingest('cpslai1/oee', payload);
  }
}

const PHYSICAL_RECORD_TYPES = ['telemetry', 'operational_state', 'oee', 'health'];

export async function loadPhysicalLearningHistory(config, { fetchImpl = fetch, now = () => new Date(), fromOverride = null } = {}) {
  const to = now().toISOString();
  const from = fromOverride || new Date(Date.parse(to) - config.historyHours * 60 * 60 * 1000).toISOString();
  const records = [];
  const pagination = {};
  const partialReasons = [];
  let complete = true;
  let error = null;
  for (const recordType of PHYSICAL_RECORD_TYPES) {
    let cursor = null;
    let pages = 0;
    do {
      const url = new URL(config.queryApiUrl);
      for (const [key, value] of Object.entries({ recordType, from, to, order: 'asc', limit: String(config.historyPageSize) })) url.searchParams.set(key, value);
      if (cursor) url.searchParams.set('cursor', cursor);
      let response;
      try {
        response = await fetchImpl(url, { headers: config.queryApiToken ? { Authorization: `Bearer ${config.queryApiToken}` } : {}, cache: 'no-store' });
      } catch (cause) {
        complete = false;
        error = cause.message;
        cursor = null;
        break;
      }
      if (!response.ok) {
        complete = false;
        error = `Query API returned HTTP ${response.status} for ${recordType}.`;
        cursor = null;
        break;
      }
      const body = await response.json();
      records.push(...(Array.isArray(body.data) ? body.data : []));
      pages += 1;
      cursor = body.page?.nextCursor || null;
    } while (cursor && pages < config.historyMaxPages && records.length < config.maxPhysicalLearningRecords);
    if (cursor) {
      complete = false;
      partialReasons.push({ recordType, reason: pages >= config.historyMaxPages ? 'PAGE_LIMIT_REACHED' : records.length >= config.maxPhysicalLearningRecords ? 'RECORD_LIMIT_REACHED' : 'QUERY_HAS_MORE' });
    }
    pagination[recordType] = { pages, recordCount: records.filter((record) => record.recordType === recordType).length, hasMore: Boolean(cursor) };
    if (records.length >= config.maxPhysicalLearningRecords) {
      complete = false;
      partialReasons.push({ recordType, reason: 'RECORD_LIMIT_REACHED' });
      break;
    }
  }
  const times = records.map((record) => Date.parse(record.sourceTimestamp || record.payload?.timestamp || record.payload?.calculatedAt)).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    records,
    reconstruction: {
      requestedFrom: from, requestedTo: to,
      actualFrom: times.length ? new Date(times[0]).toISOString() : null,
      actualTo: times.length ? new Date(times.at(-1)).toISOString() : null,
      complete, partial: !complete, recordLimit: config.maxPhysicalLearningRecords,
      pageLimit: config.historyMaxPages, pageSize: config.historyPageSize,
      pages: pagination, partialReasons, error,
    },
  };
}

export async function startPhysicalLearningService(config, dependencies = {}) {
  const connect = dependencies.mqttConnect || mqtt.connect;
  const fetchImpl = dependencies.fetch || fetch;
  const logger = dependencies.logger || console;
  const now = dependencies.now || (() => new Date().toISOString());
  const model = dependencies.model || new PhysicalLearningModel({ maxRecords: config.maxPhysicalLearningRecords, now });
  const reasoning = dependencies.reasoning || (config.physicalReasoningEnabled ? new PhysicalReasoningEngine({
    minimumReferenceSamples: config.reasoningMinimumReferenceSamples,
    zScoreThreshold: config.reasoningZScoreThreshold,
    communicationTimeoutMs: config.reasoningCommunicationTimeoutMs,
    now,
  }) : null);
  const prediction = dependencies.prediction || (config.physicalPredictionEnabled ? new PhysicalPredictionEngine({
    minimumCycleSamples: config.predictionMinimumCycleSamples,
    windowSize: config.predictionCycleWindowSize,
    now,
  }) : null);
  const recommendation = dependencies.recommendation || (config.physicalRecommendationEnabled ? new PhysicalRecommendationEngine({ now }) : null);
  const client = connect(config.physicalMqttUrl, {
    clientId: `${config.clientId}-physical-learning`, username: config.mqttUsername, password: config.mqttPassword,
    reconnectPeriod: 5000, clean: true, connectTimeout: 5000,
  });
  let bootstrapped = false;
  let bootstrapStarted = false;
  let predictionPublishedDuringBootstrap = false;
  let latestPredictionResult = null;
  let bootstrapBuffer = [];
  let droppedDuringBootstrap = 0;
  let staleBufferedMessagesDropped = 0;
  let lastPublishedVersion = null;
  let heartbeatTimer = null;
  let reasoningFreshnessTimer = null;
  let checkpointWrite = Promise.resolve();
  let mqttConnected = false;
  const publishModel = (envelope, { heartbeat = false, force = false } = {}) => {
    if (!envelope || (!heartbeat && !force && envelope.modelVersion === lastPublishedVersion)) return;
    client.publish(OUTPUT_TOPIC, JSON.stringify(envelope), { qos: 1, retain: true }, (error) => {
      if (error) logger.error(`[PHYSICAL_LEARNING_PUBLISH_ERROR] ${error.message}`);
      else {
        lastPublishedVersion = envelope.modelVersion;
        logger.info(`[PHYSICAL_LEARNING_PUBLISHED] version=${envelope.modelVersion} status=${envelope.modelStatus} updateState=${envelope.updateState} evaluations=${envelope.uniqueEvaluationCount}${heartbeat ? ' heartbeat=true' : ''}`);
      }
    });
  };
  const persistCheckpoint = () => {
    const snapshot = model.toCheckpointState();
    checkpointWrite = checkpointWrite
      .catch(() => {})
      .then(() => writePhysicalLearningCheckpoint(config.checkpointPath, snapshot, { now }))
      .catch((error) => logger.error(`[PHYSICAL_LEARNING_CHECKPOINT_WRITE_ERROR] ${error.message}`));
    return checkpointWrite;
  };
  const publishReasoning = (envelope) => {
    if (!envelope) return;
    client.publish(PHYSICAL_REASONING_TOPIC, JSON.stringify(envelope), { qos: 1, retain: true }, (error) => {
      if (error) logger.error(`[PHYSICAL_REASONING_PUBLISH_ERROR] ${error.message}`);
      else logger.info(`[PHYSICAL_REASONING_PUBLISHED] id=${envelope.reasoningId} state=${envelope.reasoningState} model=${envelope.modelVersion}`);
    });
  };
  const publishPrediction = (envelope) => {
    if (!envelope) return;
    latestPredictionResult = envelope;
    if (!bootstrapped) predictionPublishedDuringBootstrap = true;
    client.publish(PHYSICAL_PREDICTION_TOPIC, JSON.stringify(envelope), { qos: 1, retain: true }, (error) => {
      if (error) logger.error(`[PHYSICAL_PREDICTION_PUBLISH_ERROR] ${error.message}`);
      else logger.info(`[PHYSICAL_PREDICTION_PUBLISHED] id=${envelope.predictionId} state=${envelope.predictionState} model=${envelope.modelVersion} evaluated=${envelope.evaluationMetrics.evaluatedForecastCount}`);
    });
  };
  const publishRecommendation = (envelope) => {
    if (!envelope || !recommendation) return;
    client.publish(PHYSICAL_RECOMMENDATION_TOPIC, JSON.stringify(envelope), { qos: 1, retain: true }, (error) => {
      if (error) logger.error(`[PHYSICAL_RECOMMENDATION_PUBLISH_ERROR] ${error.message}`);
      else logger.info(`[PHYSICAL_RECOMMENDATION_PUBLISHED] id=${envelope.recommendationId} state=${envelope.recommendationState} action=${envelope.action} model=${envelope.modelVersion}`);
    });
  };
  const updateRecommendation = (reasoningResult, predictionResult = null) => {
    if (!recommendation || (!reasoningResult && !predictionResult)) return;
    publishRecommendation(recommendation.evaluate({
      model: model.envelope({ updateState: 'IDLE' }),
      reasoning: reasoningResult || reasoning?.lastResult,
      prediction: predictionResult || latestPredictionResult,
    }));
  };
  const acceptMessage = (topic, bytes) => {
    const payload = parseMqttPayload(bytes);
    const referenceModel = reasoning ? structuredClone(model.envelope({ updateState: 'IDLE' })) : null;
    const predictionReference = prediction ? structuredClone(model.envelope({ updateState: 'IDLE' })) : null;
    const recordsBefore = prediction ? [...model.records.values()].map((record) => structuredClone(record)) : null;
    const previousReasoningState = reasoning?.lastResult?.reasoningState || null;
    const communicationRecovery = reasoning?.observeCommunication(topic, payload, referenceModel);
    const result = model.ingest(topic, payload);
    const reasoningResult = reasoning?.evaluate(topic, payload, referenceModel, { comparisonsEnabled: result.accepted });
    const effectiveReasoningResult = reasoningResult || communicationRecovery;
    if (result.accepted || ['COMMUNICATION_LOST', 'INACTIVE'].includes(effectiveReasoningResult?.reasoningState) || previousReasoningState === 'COMMUNICATION_LOST') publishReasoning(effectiveReasoningResult);
    let predictionResult = null;
    if (communicationRecovery && prediction && previousReasoningState === 'COMMUNICATION_LOST') {
      predictionResult = prediction.markCommunicationRecovered(predictionReference, communicationRecovery);
      publishPrediction(predictionResult);
    }
    if (result.accepted) void persistCheckpoint();
    if (result.changed) publishModel(result.envelope);
    if (prediction && result.accepted && ['cpslai1/oee', 'cpslai1/health'].includes(topic)) {
      const predictionRecord = topic === 'cpslai1/oee'
        ? { cpsId: 'cpslai1', recordType: 'oee', topic, sourceTimestamp: payload.timestamp || payload.calculatedAt, payload: { ...payload, cpsId: payload.cpsId || 'cpslai1' }, provenance: { sourceTopic: topic } }
        : [...recordsBefore]
          .filter((item) => item.recordType === 'oee' && item.topic === 'cpslai1/oee')
          .sort((left, right) => Date.parse(left.sourceTimestamp || '') - Date.parse(right.sourceTimestamp || ''))
          .at(-1);
      const predictionPayload = predictionRecord?.payload;
      const sourceAt = Date.parse(predictionPayload?.timestamp || predictionPayload?.calculatedAt || predictionRecord?.sourceTimestamp || '');
      const receivedAt = Date.parse(now());
      const timestampCurrent = Number.isFinite(sourceAt) && Number.isFinite(receivedAt) && sourceAt <= receivedAt && receivedAt - sourceAt <= config.reasoningCommunicationTimeoutMs;
      const commValue = String(predictionPayload?.communication?.state || '').toUpperCase();
      const communicationEvidence = reasoning?.lastCommunicationEvidence;
      const communicationEvidenceAge = receivedAt - Number(communicationEvidence?.receivedAt);
      const currentStatusFresh = communicationEvidence?.state === 'CURRENT' && Number.isFinite(communicationEvidenceAge) && communicationEvidenceAge >= 0 && communicationEvidenceAge <= config.reasoningCommunicationTimeoutMs;
      const reasoningCommunicationState = reasoningResult?.communicationState || reasoning?.lastResult?.communicationState;
      const communicationState = predictionPayload?.communication?.available === false || predictionPayload?.communication?.dataFresh === false || commValue === 'COMMUNICATION_LOST'
        ? 'LOST'
        : timestampCurrent && (predictionPayload?.communication?.available === true || predictionPayload?.communication?.dataFresh === true || commValue === 'CURRENT' || reasoningCommunicationState === 'CURRENT' || currentStatusFresh)
          ? 'CURRENT' : 'UNKNOWN';
      if (predictionRecord && predictionPayload) predictionResult = prediction.observe({
        payload: predictionPayload,
        modelBefore: predictionReference,
        modelAfter: model.envelope({ updateState: 'IDLE' }),
        recordsBefore,
        record: topic === 'cpslai1/oee'
          ? predictionRecord
          : { cpsId: 'cpslai1', recordType: 'health', topic, sourceTimestamp: payload.timestamp || payload.calculatedAt, payload: { ...payload, cpsId: payload.cpsId || 'cpslai1' }, provenance: { sourceTopic: topic } },
        activityState: predictionPayload.measurementWindow?.oeeClassification?.state || reasoningResult?.activityState,
        communicationState,
      });
      if (predictionResult) publishPrediction(predictionResult);
    }
    updateRecommendation(effectiveReasoningResult, predictionResult);
    return result;
  };
  const bootstrap = async () => {
    if (bootstrapStarted) return;
    bootstrapStarted = true;
    try {
      const checkpointRead = await readPhysicalLearningCheckpoint(config.checkpointPath);
      const checkpointWasValid = checkpointRead.status === 'valid';
      let checkpointLoaded = false;
      if (checkpointWasValid) {
        try {
          const restored = model.restoreCheckpointState(checkpointRead.checkpoint.modelState);
          checkpointLoaded = true;
          logger.info(`[PHYSICAL_LEARNING_CHECKPOINT_LOADED] records=${checkpointRead.checkpoint.modelState.records.length} version=${restored.envelope.modelVersion} versionPreserved=${restored.versionPreserved}`);
        } catch (error) {
          logger.warn(`[PHYSICAL_LEARNING_CHECKPOINT_INCOMPATIBLE] ${error.message}`);
        }
      } else if (checkpointRead.status === 'invalid') {
        logger.warn(`[PHYSICAL_LEARNING_CHECKPOINT_INVALID] ${checkpointRead.error}`);
      }

      const checkpointLastAt = checkpointLoaded ? Date.parse(model.lastTimestamp || '') : NaN;
      const catchupFrom = Number.isFinite(checkpointLastAt)
        ? new Date(checkpointLastAt - config.checkpointOverlapMs).toISOString()
        : null;
      const loaded = await loadPhysicalLearningHistory(config, { fetchImpl, now: () => new Date(now()), fromOverride: catchupFrom });
      let buffered = bootstrapBuffer;
      bootstrapBuffer = [];
      if (!checkpointLoaded) {
        const requestedFromMs = Date.parse(loaded.reconstruction.requestedFrom || '');
        buffered = buffered.filter((message) => {
          const messageAt = Date.parse(message.payload?.timestamp || message.payload?.calculatedAt || '');
          if (Number.isFinite(requestedFromMs) && Number.isFinite(messageAt) && messageAt < requestedFromMs) {
            staleBufferedMessagesDropped += 1;
            return false;
          }
          return true;
        });
        model.reconstruct(loaded.records, loaded.reconstruction);
      } else {
        const baselineComplete = model.reconstruction.knowledgeComplete ?? model.reconstruction.complete;
        const mergedReconstruction = {
          ...model.reconstruction,
          knowledgeComplete: Boolean(baselineComplete),
          catchUp: {
            requestedFrom: loaded.reconstruction.requestedFrom,
            requestedTo: loaded.reconstruction.requestedTo,
            actualFrom: loaded.reconstruction.actualFrom,
            actualTo: loaded.reconstruction.actualTo,
            complete: loaded.reconstruction.complete,
            partialReasons: loaded.reconstruction.partialReasons || [],
          },
          complete: Boolean(baselineComplete && loaded.reconstruction.complete),
          partial: !Boolean(baselineComplete && loaded.reconstruction.complete),
        };
        model.reconcile(loaded.records, mergedReconstruction);
      }
      if (droppedDuringBootstrap) {
        model.reconstruction.complete = false;
        model.reconstruction.partial = true;
        model.reconstruction.partialReasons = [
          ...(model.reconstruction.partialReasons || []),
          { reason: 'MQTT_BOOTSTRAP_BUFFER_OVERFLOW', dropped: droppedDuringBootstrap },
        ];
      }
      const seededCycleSamples = prediction?.seedHistory([...model.records.values()]) || 0;
      if (prediction) logger.info(`[PHYSICAL_PREDICTION_HISTORY_SEEDED] qualifiedCycleSamples=${seededCycleSamples} window=${config.predictionCycleWindowSize}`);
      predictionPublishedDuringBootstrap = false;
      buffered.sort((a, b) => Date.parse(a.payload?.timestamp || a.payload?.calculatedAt || 0) - Date.parse(b.payload?.timestamp || b.payload?.calculatedAt || 0));
      for (const message of buffered) acceptMessage(message.topic, message.payload);
      if (checkpointLoaded && prediction && !predictionPublishedDuringBootstrap) {
        publishPrediction(prediction.initialState(
          model.envelope({ updateState: 'IDLE' }),
          reasoning?.lastResult,
          config.reasoningCommunicationTimeoutMs,
        ));
      }
      bootstrapped = true;
      const envelope = model.envelope({ updateState: 'IDLE' });
      if (staleBufferedMessagesDropped) envelope.reconstruction.staleBufferedMessagesDropped = staleBufferedMessagesDropped;
      await persistCheckpoint();
      publishModel(envelope, { force: true });
      heartbeatTimer = setInterval(() => {
        if (!bootstrapped || !mqttConnected) return;
        publishModel(model.envelope({ updateState: 'IDLE' }), { heartbeat: true });
      }, config.physicalLearningHeartbeatMs);
      if (reasoning || prediction) reasoningFreshnessTimer = setInterval(() => {
        const reference = model.envelope({ updateState: 'IDLE' });
        const freshness = reasoning?.evaluateFreshness(reference);
        if (freshness) {
          publishReasoning(freshness);
          const lostPrediction = freshness.reasoningState === 'COMMUNICATION_LOST' ? prediction?.markCommunicationLost(reference) : null;
          if (lostPrediction) publishPrediction(lostPrediction);
          updateRecommendation(freshness, lostPrediction);
        }
      }, Math.min(1000, config.reasoningCommunicationTimeoutMs));
      logger.info(`[PHYSICAL_LEARNING_REBUILT] source=${checkpointLoaded ? 'CHECKPOINT_PLUS_HISTORY' : 'HISTORY'} status=${envelope.modelStatus} records=${envelope.reconstruction.retainedRecordCount} evaluations=${envelope.uniqueEvaluationCount} complete=${envelope.reconstruction.complete} checkpoint=${config.checkpointPath}`);
      if (!loaded.reconstruction.complete || droppedDuringBootstrap) {
        logger.warn(`[PHYSICAL_LEARNING_PARTIAL_RECONSTRUCTION] ${JSON.stringify({ history: loaded.reconstruction.partialReasons || [], historyError: loaded.reconstruction.error, droppedDuringBootstrap, catchUpComplete: loaded.reconstruction.complete })}`);
      }
    } catch (error) {
      const buffered = bootstrapBuffer;
      bootstrapBuffer = [];
      if (!model.records.size) {
        const at = new Date(now());
        const requestedFrom = new Date(at.getTime() - config.historyHours * 60 * 60 * 1000).toISOString();
        model.reconstruct([], { complete: false, partial: true, error: error.message, requestedFrom, requestedTo: at.toISOString(), partialReasons: [{ reason: 'HISTORY_UNAVAILABLE', error: error.message }] });
      }
      const seededCycleSamples = prediction?.seedHistory([...model.records.values()]) || 0;
      if (prediction) logger.info(`[PHYSICAL_PREDICTION_HISTORY_SEEDED] qualifiedCycleSamples=${seededCycleSamples} window=${config.predictionCycleWindowSize}`);
      for (const message of buffered) acceptMessage(message.topic, message.payload);
      bootstrapped = true;
      const envelope = model.envelope({ updateState: 'IDLE' });
      if (staleBufferedMessagesDropped) envelope.reconstruction.staleBufferedMessagesDropped = staleBufferedMessagesDropped;
      await persistCheckpoint();
      publishModel(envelope, { force: true });
      heartbeatTimer = setInterval(() => {
        if (mqttConnected) publishModel(model.envelope({ updateState: 'IDLE' }), { heartbeat: true });
      }, config.physicalLearningHeartbeatMs);
      if (reasoning || prediction) reasoningFreshnessTimer = setInterval(() => {
        const reference = model.envelope({ updateState: 'IDLE' });
        const freshness = reasoning?.evaluateFreshness(reference);
        if (freshness) {
          publishReasoning(freshness);
          const lostPrediction = freshness.reasoningState === 'COMMUNICATION_LOST' ? prediction?.markCommunicationLost(reference) : null;
          if (lostPrediction) publishPrediction(lostPrediction);
          updateRecommendation(freshness, lostPrediction);
        }
      }, Math.min(1000, config.reasoningCommunicationTimeoutMs));
      logger.warn(`[PHYSICAL_LEARNING_HISTORY_UNAVAILABLE] ${error.message}; checkpointRestored=${model.records.size > 0}`);
    }
  };
  client.on('connect', () => {
    mqttConnected = true;
    logger.info(`[PHYSICAL_LEARNING_MQTT_CONNECTED] clientId=${config.clientId}-physical-learning broker=${config.physicalMqttUrl}`);
    client.subscribe([...PHYSICAL_LEARNING_INPUT_TOPICS], { qos: 1 }, (error) => {
      if (error) { logger.error(`[PHYSICAL_LEARNING_SUBSCRIBE_ERROR] ${error.message}`); return; }
      if (!bootstrapStarted) void bootstrap();
      else if (bootstrapped) publishModel(model.envelope({ updateState: 'IDLE' }), { force: true });
    });
  });
  client.on('message', (topic, bytes) => {
    if (!PHYSICAL_LEARNING_INPUT_TOPICS.includes(topic)) return;
    try {
      const payload = parseMqttPayload(bytes);
      if (!bootstrapped) {
        if (bootstrapBuffer.length < config.maxBootstrapBuffer) bootstrapBuffer.push({ topic, payload });
        else droppedDuringBootstrap += 1;
        return;
      }
      acceptMessage(topic, payload);
    } catch (error) { logger.warn(`[PHYSICAL_LEARNING_INPUT_REJECTED] ${topic}: ${error.message}`); }
  });
  client.on('error', (error) => logger.error(`[PHYSICAL_LEARNING_MQTT_ERROR] ${error.message}`));
  client.on('offline', () => {
    mqttConnected = false;
    if (bootstrapped) model.envelope({ updateState: 'OFFLINE' });
    logger.warn('[PHYSICAL_LEARNING_MQTT_OFFLINE] availability=OFFLINE');
  });
  client.on('reconnect', () => logger.warn('[PHYSICAL_LEARNING_MQTT_RECONNECT]'));
  return async () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (reasoningFreshnessTimer) clearInterval(reasoningFreshnessTimer);
    await checkpointWrite.catch(() => {});
    if (bootstrapped && mqttConnected) {
      const offlineEnvelope = model.envelope({ updateState: 'OFFLINE' });
      await new Promise((resolve) => client.publish(OUTPUT_TOPIC, JSON.stringify(offlineEnvelope), { qos: 1, retain: true }, resolve));
    }
    return new Promise((resolve) => client.end(false, {}, resolve));
  };
}

export async function startService(config = loadConfig(), dependencies = {}) {
  if (!config.enabled) throw new Error('CPS-LAI-01 cognitive service is disabled. Set CPSLAI1_COGNITIVE_ENABLED=true only for an approved experiment.');
  if (config.physicalLearningEnabled) return startPhysicalLearningService(config, dependencies);
  const connect = dependencies.mqttConnect || mqtt.connect;
  const logger = dependencies.logger || console;
  const analysis = dependencies.analysis || new CognitiveAnalysis(config);
  const publication = dependencies.publication || new PublicationController({ minimumIntervalMs: config.publicationIntervalMs });
  let receivedCount = 0;
  let lastDecisionReason = null;
  await preloadHistory(analysis, config);
  logger.info(`[COGNITIVE_START] clientId=${config.clientId} broker=${config.mqttUrl} windowMs=${config.bucketMs} minimumSamples=${config.minimumSamples}`);
  const client = connect(config.mqttUrl, {
    clientId: config.clientId, username: config.mqttUsername, password: config.mqttPassword,
    reconnectPeriod: 5000, clean: true,
  });
  client.on('connect', () => {
    logger.info(`[COGNITIVE_MQTT_CONNECTED] clientId=${config.clientId}`);
    client.subscribe([...INPUT_TOPICS], { qos: 1 }, (error, granted = []) => {
      if (error) {
        logger.error(`[COGNITIVE_SUBSCRIBE_ERROR] ${error.message}`);
        return;
      }
      const subscriptions = granted.map(({ topic, qos }) => `${topic}:${qos}`).join(',');
      logger.info(`[COGNITIVE_SUBSCRIBED] ${subscriptions}`);
    });
  });
  client.on('error', (error) => logger.error(`[COGNITIVE_MQTT_ERROR] ${error.message}`));
  client.on('reconnect', () => logger.warn('[COGNITIVE_MQTT_RECONNECT]'));
  client.on('offline', () => logger.warn('[COGNITIVE_MQTT_OFFLINE]'));
  client.on('close', () => logger.warn('[COGNITIVE_MQTT_CLOSED]'));
  client.on('message', async (topic, bytes) => {
    try {
      receivedCount += 1;
      const envelope = analysis.ingest(topic, parseMqttPayload(bytes));
      if (receivedCount === 1 || receivedCount % 30 === 0) {
        logger.info(`[COGNITIVE_INPUT_RECEIVED] count=${receivedCount} topic=${topic} timestamp=${envelope.evidenceWindow?.to ?? envelope.timestamp} samples=${envelope.evidenceWindow?.rawSampleCount ?? envelope.evidenceWindow?.sampleCount ?? 0}`);
      }
      if (topic !== 'cpslai1/oee') return;
      const decision = publication.shouldPublish(envelope);
      if (decision.publish || decision.reason !== lastDecisionReason || receivedCount % 30 === 0) {
        logger.info(`[COGNITIVE_EVALUATED] samples=${envelope.evidenceWindow?.rawSampleCount ?? envelope.evidenceWindow?.sampleCount ?? 0} learning=${envelope.learning?.state} prediction=${envelope.prediction?.state} publish=${decision.publish} reason=${decision.reason}`);
      }
      lastDecisionReason = decision.reason;
      if (!decision.publish) return;
      client.publish(OUTPUT_TOPIC, JSON.stringify(envelope), { qos: 1, retain: false }, (error) => {
        if (error) {
          logger.error(`[COGNITIVE_PUBLISH_ERROR] topic=${OUTPUT_TOPIC} ${error.message}`);
          return;
        }
        logger.info(`[COGNITIVE_PUBLISHED] topic=${OUTPUT_TOPIC} timestamp=${envelope.timestamp} learning=${envelope.learning?.state} reason=${decision.reason}`);
      });
    } catch (error) {
      logger.error(`[COGNITIVE_INPUT_REJECTED] ${topic}: ${error.message}`);
    }
  });
  return async () => new Promise((resolve) => client.end(false, {}, resolve));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startService().then((stopService) => {
    let shutdownPromise = null;
    const shutdown = (signal) => {
      if (shutdownPromise) return;
      console.info(`[COGNITIVE_SHUTDOWN] signal=${signal}`);
      shutdownPromise = Promise.resolve(stopService()).catch((error) => {
        console.error(`[COGNITIVE_SHUTDOWN_ERROR] ${error.message}`);
        process.exitCode = 1;
      });
    };
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(signal, () => shutdown(signal));
  }).catch((error) => {
    console.error(`[COGNITIVE_START_ERROR] ${error.message}`);
    process.exitCode = 1;
  });
}
