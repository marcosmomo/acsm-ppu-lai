import {
  filterContributionRanking,
  filterManagedArrayByCps,
  getActiveAcsmConfig,
  keepManagedValue,
  normalizeCpsId,
  resolveCpsDisplayName,
} from './config.js';
import { sanitizeTextDeep, sanitizeTextEncoding, sanitizeTextList } from '../text/sanitizeTextEncoding.js';

const ACTIVE_ACSM = getActiveAcsmConfig();
const ACSM_TOPICS = ACTIVE_ACSM.topics || {};
const createLevel3PublisherService = () => ({
  publish: () => Promise.resolve(null),
  buildPackage: (payload = {}) => payload,
});
const createSupplyChainCoordinatorService = () => ({
  update: () => null,
  ingest: () => null,
  getState: () => ({}),
});
const createSupplyChainPublisherService = () => ({
  publish: () => Promise.resolve(null),
});
const createStableSignature = (value) => {
  const seen = new WeakSet();
  return JSON.stringify(value || {}, (key, item) => {
    if (['timestamp', 'ts', 'generatedAt', 'lastUpdate', 'receivedAt'].includes(key)) {
      return undefined;
    }
    if (item && typeof item === 'object') {
      if (seen.has(item)) return undefined;
      seen.add(item);
    }
    return item;
  });
};
const sanitizeManagedText = (value) => {
  if (value === undefined || value === null) return value ?? null;
  return sanitizeTextEncoding(value, { fallback: '' })
    .replace(/cps[\s_-]*0*\d+/gi, (match) => keepManagedValue(match, ACTIVE_ACSM) || '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};
const normalizeManagedReferenceObject = (value) => {
  if (!value) return null;
  if (typeof value === 'string') {
    return keepManagedValue(value, ACTIVE_ACSM);
  }
  const cpsId = keepManagedValue(
    value?.cpsId || value?.id || value?.baseTopic || value?.cps,
    ACTIVE_ACSM
  );
  if (!cpsId) return null;
  return {
    ...value,
    cpsId,
  };
};
const normalizeManagedArrayEntries = (items) =>
  filterManagedArrayByCps(items, ACTIVE_ACSM).map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return typeof item === 'string' ? sanitizeManagedText(item) : item;
    }
    return {
      ...item,
      ...(item?.cpsId !== undefined ? { cpsId: keepManagedValue(item.cpsId, ACTIVE_ACSM) } : {}),
      ...(item?.id !== undefined && keepManagedValue(item.id, ACTIVE_ACSM)
        ? { id: keepManagedValue(item.id, ACTIVE_ACSM) }
        : {}),
      ...(item?.sourceCps !== undefined && keepManagedValue(item.sourceCps, ACTIVE_ACSM)
        ? { sourceCps: keepManagedValue(item.sourceCps, ACTIVE_ACSM) }
        : {}),
      ...(item?.targetCps !== undefined && keepManagedValue(item.targetCps, ACTIVE_ACSM)
        ? { targetCps: keepManagedValue(item.targetCps, ACTIVE_ACSM) }
        : {}),
      ...(item?.relatedCps !== undefined
        ? {
            relatedCps: Array.isArray(item.relatedCps)
              ? item.relatedCps
                  .map((entry) => keepManagedValue(entry, ACTIVE_ACSM))
                  .filter(Boolean)
              : keepManagedValue(item.relatedCps, ACTIVE_ACSM),
          }
        : {}),
    };
  });
const normalizeSystemAnalytics = (payload) => {
  const p = payload || {};
  const criticalCps = keepManagedValue(
    p.criticalCps || p.criticalCPS?.cpsId || p.dominantCps || p.highestLossCps,
    ACTIVE_ACSM
  );
  const currentBottleneck = keepManagedValue(
    p.currentBottleneck || p.bottleneckCps || p.bottleneck?.cpsId || p.bottleneck,
    ACTIVE_ACSM
  );
  const dominantCps = keepManagedValue(
    p.dominantCps || p.criticalCps || p.criticalCPS?.cpsId || p.highestLossCps,
    ACTIVE_ACSM
  );
  const cpsContributionRanking = (p.cpsContributionRanking || p.contributionRanking || [])
    .map((item) => ({
      ...item,
      cpsId: normalizeCpsId(item?.cpsId || item?.id || item?.baseTopic || item?.cps),
      cpsName: resolveCpsDisplayName(
        item?.cpsId || item?.id || item?.baseTopic || item?.cps,
        [],
        item?.cpsName || item?.name
      ),
    }))
    .filter((item) => item?.cpsId);
  const criticalityRanking = filterContributionRanking(
    p.criticalityRanking || p.criticality || [],
    ACTIVE_ACSM
  );
  const dominantLosses = normalizeManagedArrayEntries(p.dominantLosses || []);
  const crossCpsPatterns = normalizeManagedArrayEntries(
    p.crossCpsPatterns || p.systemEvidence?.crossCpsPatterns || p.evidence?.crossCpsPatterns || []
  );
  const riskDrivers = normalizeManagedArrayEntries(
    p.riskDrivers || p.systemEvidence?.riskDrivers || p.evidence?.riskDrivers || []
  );
  const dominantSignals = normalizeManagedArrayEntries(
    p.systemEvidence?.dominantSignals || p.evidence?.dominantSignals || []
  );
  const supportingSignals = normalizeManagedArrayEntries(p.supportingSignals || []);
  const systemEvidence = {
    ...sanitizeTextDeep(p.systemEvidence || {}),
    dominantSignals: sanitizeTextList(dominantSignals),
    crossCpsPatterns: sanitizeTextList(crossCpsPatterns),
    riskDrivers: sanitizeTextList(riskDrivers),
  };
  const payloadActionPlan = sanitizeTextDeep(p.actionPlan || {});
  const fallbackActionPlan = buildFallbackActionPlan(p, criticalCps, currentBottleneck);
  const actionPlan = {
    ...fallbackActionPlan,
    ...payloadActionPlan,
    recommendedFocus:
      sanitizeManagedText(payloadActionPlan?.recommendedFocus || fallbackActionPlan?.recommendedFocus) ||
      null,
    targetCps: keepManagedValue(
      payloadActionPlan?.targetCps || fallbackActionPlan?.targetCps,
      ACTIVE_ACSM
    ),
    recommendation: sanitizeManagedText(payloadActionPlan?.recommendation),
    priority:
      sanitizeManagedText(payloadActionPlan?.priority || fallbackActionPlan?.priority) || null,
  };
  return {
    ...sanitizeTextDeep(p),
    criticalCps,
    currentBottleneck,
    bottleneckCps: currentBottleneck,
    dominantCps,
    criticalCPS: normalizeManagedReferenceObject(p.criticalCPS || criticalCps),
    bottleneck: normalizeManagedReferenceObject(p.bottleneck || currentBottleneck),
    cpsContributionRanking,
    criticality: criticalityRanking,
    criticalityRanking,
    dominantLosses,
    crossCpsPatterns,
    riskDrivers,
    supportingSignals,
    systemEvidence,
    explanation: sanitizeManagedText(p.explanation),
    recommendation: sanitizeManagedText(p.recommendation),
    recommendedFocus:
      sanitizeManagedText(keepManagedValue(p.recommendedFocus, ACTIVE_ACSM)) ||
      actionPlan.recommendedFocus ||
      null,
    actionPlan,
    coordinatorOutput: p.coordinatorOutput
      ? {
          ...sanitizeTextDeep(p.coordinatorOutput),
          criticalCPS: criticalCps,
          recommendation: sanitizeManagedText(p.coordinatorOutput?.recommendation),
          explanation: sanitizeManagedText(p.coordinatorOutput?.explanation),
        }
      : p.coordinatorOutput,
    evidence: {
      ...sanitizeTextDeep(p.evidence || {}),
      dominantSignals: sanitizeTextList(dominantSignals),
      crossCpsPatterns: sanitizeTextList(crossCpsPatterns),
      riskDrivers: sanitizeTextList(riskDrivers),
    },
  };
};

const hasKeys = (obj) =>
  !!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length > 0;

const hasItems = (arr) => Array.isArray(arr) && arr.length > 0;
const isPlainObject = (value) =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const mergeDefinedDeep = (existing, incoming) => {
  if (incoming === undefined || incoming === null) return existing ?? null;

  if (Array.isArray(incoming)) {
    return incoming;
  }

  if (isPlainObject(existing) && isPlainObject(incoming)) {
    const merged = { ...existing };

    Object.entries(incoming).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      merged[key] = mergeDefinedDeep(existing?.[key], value);
    });

    return merged;
  }

  if (isPlainObject(incoming)) {
    const merged = {};

    Object.entries(incoming).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      merged[key] = mergeDefinedDeep(undefined, value);
    });

    return merged;
  }

  return incoming;
};

const getCoordinatorAcsmIdFromTopic = (topic = '') => {
  const acsmId = normalizeTopic(topic).match(/^(acsm[123])\//)?.[1];
  return COORDINATOR_ACSM_IDS.includes(acsmId) ? acsmId : null;
};

const getCoordinatorSnapshotPresence = (snapshots = {}) =>
  COORDINATOR_ACSM_IDS.reduce(
    (acc, acsmId) => ({
      ...acc,
      [acsmId]: hasKeys(snapshots?.[acsmId]),
    }),
    {}
  );

const buildCoordinatorSnapshotPatch = ({ acsmId, topic, payload, systemAnalytics } = {}) => {
  const raw =
    payload?.payload && isPlainObject(payload.payload)
      ? payload.payload
      : payload && isPlainObject(payload)
        ? payload
        : {};
  const normalizedTopic = normalizeTopic(topic);
  const sourceAcsm = acsmId || getCoordinatorAcsmIdFromTopic(normalizedTopic) || 'acsm1';
  const hasSystemAnalyticsShape =
    normalizedTopic.endsWith('/oee') ||
    normalizedTopic.includes('/analytics') ||
    hasKeys(raw.systemAnalytics) ||
    hasKeys(raw.analytics) ||
    raw.globalOEE !== undefined ||
    raw.globalSummary !== undefined ||
    raw.plantKnowledge !== undefined;
  const analytics = systemAnalytics || raw.systemAnalytics || raw.analytics || (hasSystemAnalyticsShape ? raw : null);
  const reasoning =
    raw.systemReasoning ||
    raw.globalExecutiveReasoning ||
    raw.reasoning ||
    (normalizedTopic.endsWith('/reasoning') ? raw : null);
  const learning =
    raw.systemLearningModel ||
    raw.level3LearningModel ||
    raw.learning ||
    (normalizedTopic.endsWith('/learning') ? raw : null);
  const knowledge =
    normalizedTopic.includes('/knowledge/') ||
    raw.messageType === 'level3_knowledge_package' ||
    raw.messageType === 'global_supplychain_knowledge'
      ? raw
      : raw.knowledge || raw.knowledgeGlobal || null;
  const timestamp = raw.timestamp || raw.generatedAt || raw.isoDate || new Date().toISOString();
  const ts = Number(raw.ts || Date.parse(timestamp) || Date.now());
  const managedCpsIds =
    raw.managedCpsIds ||
    raw.managedCps ||
    raw.globalSummary?.managedCpsIds ||
    raw.plantKnowledge?.managedCpsIds ||
    [];
  const managedCpsCount = Number(
    raw.managedCpsCount ??
      raw.globalSummary?.managedCpsCount ??
      raw.plantKnowledge?.managedCpsCount ??
      (Array.isArray(managedCpsIds) ? managedCpsIds.length : 0)
  );

  return {
    source: sourceAcsm,
    lastTopic: normalizedTopic || null,
    ts,
    timestamp,
    lastUpdate: timestamp,
    systemAnalytics: analytics && hasKeys(analytics) ? analytics : null,
    reasoning: reasoning && hasKeys(reasoning) ? reasoning : null,
    learning: learning && hasKeys(learning) ? learning : null,
    knowledge: knowledge && hasKeys(knowledge) ? knowledge : null,
    executiveSummary:
      raw.executiveSummary ||
      raw.globalExecutiveReasoning?.executiveInterpretation ||
      raw.systemReasoning?.executiveInterpretation ||
      raw.reasoning?.executiveInterpretation ||
      null,
    cpsManaged: {
      ids: Array.isArray(managedCpsIds) ? managedCpsIds : [],
      count: Number.isFinite(managedCpsCount) ? managedCpsCount : 0,
    },
  };
};

const mergeCoordinatorSnapshot = (existing, incoming) => {
  const merged = mergeDefinedDeep(existing || {}, incoming || {});
  return hasKeys(merged) ? merged : null;
};

const buildCoordinatorPayload = (snapshots = {}) => {
  const coordinatorPayload = COORDINATOR_ACSM_IDS.reduce(
    (acc, acsmId) => ({
      ...acc,
      [acsmId]: snapshots?.[acsmId] && hasKeys(snapshots[acsmId]) ? snapshots[acsmId] : null,
    }),
    {}
  );

  return {
    schemaVersion: '1.0',
    messageType: 'coordinator_supply_chain',
    source: 'acsm1',
    target: 'supply_chain_coordinator',
    ts: Date.now(),
    timestamp: new Date().toISOString(),
    coordinatorPayload,
  };
};

const mergeAnalyticsSection = (existing, incoming) => {
  if (incoming === undefined || incoming === null) return existing ?? null;
  if (isPlainObject(existing) && isPlainObject(incoming)) {
    return {
      ...existing,
      ...incoming,
    };
  }
  return incoming;
};

const mergeCpsAnalyticsEntry = (existing = {}, incoming = {}) => ({
  ...existing,
  ...incoming,
  cpsId: incoming?.cpsId ?? existing?.cpsId ?? null,
  cpsName: incoming?.cpsName ?? existing?.cpsName ?? null,
  oee: mergeAnalyticsSection(existing?.oee, incoming?.oee),
  learning: mergeAnalyticsSection(existing?.learning, incoming?.learning),
  reasoning: mergeAnalyticsSection(existing?.reasoning, incoming?.reasoning),
  statistics: mergeAnalyticsSection(existing?.statistics, incoming?.statistics),
  features: mergeAnalyticsSection(existing?.features, incoming?.features),
  window: mergeAnalyticsSection(existing?.window, incoming?.window),
  totals: mergeAnalyticsSection(existing?.totals, incoming?.totals),
  evidence: mergeAnalyticsSection(existing?.evidence, incoming?.evidence),
  basis: mergeAnalyticsSection(existing?.basis, incoming?.basis),
  timeSeriesFeatures: mergeAnalyticsSection(
    existing?.timeSeriesFeatures,
    incoming?.timeSeriesFeatures
  ),
  ai: mergeAnalyticsSection(existing?.ai, incoming?.ai),
  aiOriginalBlock: mergeAnalyticsSection(existing?.aiOriginalBlock, incoming?.aiOriginalBlock),
  analysisMode: incoming?.analysisMode ?? existing?.analysisMode ?? null,
  aiLastUpdate: incoming?.aiLastUpdate ?? existing?.aiLastUpdate ?? null,
  sourceStatus: incoming?.sourceStatus ?? existing?.sourceStatus ?? null,
  lastUpdate: incoming?.lastUpdate ?? existing?.lastUpdate ?? null,
});

const normalizeEvidenceAgainstBaseline = (raw) => {
  if (!isPlainObject(raw)) return null;

  const normalized = {
    cycleDeltaPct: raw?.cycleDeltaPct ?? raw?.CycleDeltaPct ?? null,
    rpmDeltaPct: raw?.rpmDeltaPct ?? raw?.RPMDeltaPct ?? null,
    torqueDeltaPct: raw?.torqueDeltaPct ?? raw?.TorqueDeltaPct ?? null,
    temperatureDeltaPct:
      raw?.temperatureDeltaPct ?? raw?.TemperatureDeltaPct ?? raw?.tempDeltaPct ?? null,
    tempDeltaPct: raw?.tempDeltaPct ?? raw?.temperatureDeltaPct ?? raw?.TemperatureDeltaPct ?? null,
    oeeDeltaPct: raw?.oeeDeltaPct ?? raw?.OEEDeltaPct ?? null,
  };

  return Object.values(normalized).some((value) => value !== null) ? normalized : raw;
};

const extractLocalBaselineEvidence = (payload) => {
  const candidates = [
    payload?.evidence,
    payload?.basis,
    payload?.learning?.evidence,
    payload?.learning?.basis,
    payload?.learning?.Evidence,
    payload?.learning?.Basis,
    payload?.timeSeriesFeatures?.quickSignals,
    payload?.learning?.timeSeriesFeatures?.quickSignals,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeEvidenceAgainstBaseline(candidate);
    if (normalized) return normalized;
  }

  return null;
};

export const useCPSContext = () => {
  const context = useContext(CPSContext);

  if (!context) {
    throw new Error('useCPSContext must be used within a CPSProvider');
  }

  return context;
};

const DEFAULT_BROKER_URL =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? 'wss://localhost:9001/mqtt'
    : 'ws://localhost:9001/mqtt';

const joinTopic = (base, suffix) =>
  `${String(base).replace(/\/+$/, '')}/${String(suffix).replace(/^\/+/, '')}`;
const isValidMqttTopic = (topic) => typeof topic === 'string' && topic.trim().length > 0;

const COMMAND_TOPIC_SUFFIX = 'cmd';
const DATA_TOPIC_SUFFIX = 'data';
const ACK_TOPIC_SUFFIX = 'ack';
const STATUS_TOPIC_SUFFIX = 'status';
const HEALTH_TOPIC_SUFFIX = 'health';
const ALARM_TOPIC_SUFFIX = 'alarm';
const OEE_TOPIC_SUFFIX = 'oee';
const LEARNING_TOPIC_SUFFIX = 'learning';
const SUPPLY_CHAIN_REASONING_TOPIC = 'supplychain/reasoning';
const LEVEL3_LAST_PUBLISH_AT_KEY = 'level3_last_publish_at';
const LEVEL3_AUTO_PUBLISH_ENABLED_KEY = 'level3_auto_publish_enabled';
const LEVEL3_LAST_PAYLOAD_KEY = 'level3_last_payload';
const SUPPLY_CHAIN_FEEDBACK_GLOBAL_TOPIC =
  ACSM_TOPICS.supplyChainFeedbackGlobal || 'supplychain/feedback/global';
const SUPPLY_CHAIN_FEEDBACK_LOCAL_TOPIC =
  ACSM_TOPICS.supplyChainFeedbackLocal || `supplychain/feedback/${ACTIVE_ACSM.id}`;

const DEBUG_LOG_ALL_TOPICS = true;
const FEATURE_UI_UPDATE_MS = 5000;

const LIFECYCLE_UNPLUG_REQUEST_TOPIC = ACSM_TOPICS.lifecycleUnplugRequest;
const LIFECYCLE_UPDATE_FUNCTIONS_TOPIC = ACSM_TOPICS.lifecycleUpdateFunctions;
const AUTOUNPLUG_DEDUP_MS = 15000;

const MAX_INGESTION_BUFFER = 300;
const MAX_HISTORY_PER_CPS = 500;
const MAX_SYSTEM_EVENTS = 500;
const MAX_SYSTEM_SNAPSHOTS = 500;
const MAX_SYSTEM_LEARNING_HISTORY = 500;
const SYSTEM_LEARNING_WINDOW_SIZE = 6;
const SYSTEM_ANALYTICS_STABILIZATION_MS = 300;
const STABLE_SYSTEM_ANALYTICS_OEE_EPSILON = 0.003;
const STABLE_SYSTEM_ANALYTICS_RATIO_EPSILON = 0.003;
const STABLE_SYSTEM_ANALYTICS_SCORE_EPSILON = 0.01;

const buildFallbackActionPlan = (payload, criticalCps, bottleneckCps) => {
  const targetCps = keepManagedValue(criticalCps || bottleneckCps, ACTIVE_ACSM);
  const mostCriticalAcsm =
    sanitizeManagedText(payload?.mostCriticalAcsm || payload?.criticalCoordinationPoint?.acsmId) ||
    null;
  const propagationRisk = String(
    payload?.propagationRisk ||
      payload?.lossPropagation?.propagationRisk ||
      payload?.lossPropagation?.riskLevel ||
      ''
  ).toLowerCase();

  const fallback = {
    recommendedFocus: mostCriticalAcsm,
    targetCps,
    priority: propagationRisk === 'high' ? 'high' : 'medium',
  };

  return Object.values(fallback).some((value) => value !== null && value !== undefined && value !== '')
    ? fallback
    : {};
};

const clampArray = (arr, max) => {
  if (!Array.isArray(arr)) return [];
  if (arr.length <= max) return arr;
  return arr.slice(arr.length - max);
};

const nowTs = () => Date.now();

const toNumber = (v, fallback = null) => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const stripKnowledgeVolatileFields = (value) => {
  if (Array.isArray(value)) return value.map(stripKnowledgeVolatileFields);
  if (!value || typeof value !== 'object') return value;

  return Object.keys(value)
    .sort()
    .reduce((acc, key) => {
      if (['ts', 'timestamp', 'generatedAt', 'updatedAt', 'lastUpdate'].includes(key)) return acc;
      acc[key] = stripKnowledgeVolatileFields(value[key]);
      return acc;
    }, {});
};

const stableKnowledgeStringify = (value) =>
  JSON.stringify(stripKnowledgeVolatileFields(value ?? {}));

const makeLocalKnowledgeSignature = ({ cpsId, source, originalKnowledge }) =>
  `${normalizeCpsId(cpsId)}|${String(source || 'cps')}|${stableKnowledgeStringify(originalKnowledge)}`;

const normalizeSnapshotTimestamp = (value) => {
  if (value === undefined || value === null || value === '') return null;

  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;

  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
};

const isNewerSnapshot = (incomingValue, currentValue) => {
  const incomingTs = normalizeSnapshotTimestamp(incomingValue);
  const currentTs = normalizeSnapshotTimestamp(currentValue);

  if (incomingTs === null) return currentTs === null;
  return currentTs === null || incomingTs > currentTs;
};

const canonicalizeOeeBlock = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const canonicalValue =
    toNumber(source?.oee) ??
    toNumber(source?.value) ??
    toNumber(source?.current) ??
    null;

  return {
    ...source,
    current: canonicalValue,
    oee: canonicalValue,
    value: canonicalValue,
  };
};

const normalizeLocalAnalyticsPayload = (payload, topic) => {
  const raw = payload && typeof payload === 'object' ? payload : {};
  const source = raw?.payload && typeof raw.payload === 'object' ? raw.payload : raw;
  const topicBase = normalizeTopic(topic).split('/')[0] || '';
  const cpsId = normalizeCpsId(source?.cpsId || raw?.cpsId || topicBase);

  if (!cpsId) return null;

  return {
    ...source,
    cpsId,
    cpsName: source?.cpsName || raw?.cpsName || cpsId,
    ts: source?.ts || raw?.ts || source?.timestamp || raw?.timestamp || Date.now(),
    timestamp: source?.timestamp || raw?.timestamp || null,
    sourceStatus: source?.sourceStatus || source?.status || raw?.sourceStatus || raw?.status || null,
    oee: canonicalizeOeeBlock(
      source?.oee && typeof source.oee === 'object'
        ? {
            ...source.oee,
            availability: source?.oee?.availability ?? source?.availability,
            performance:
              source?.oee?.performance ??
              source?.oee?.performanceDisplay ??
              source?.oee?.performanceAccumulated ??
              source?.performance,
            quality: source?.oee?.quality ?? source?.quality,
          }
        : {
            availability: source?.availability,
            performance: source?.performance,
            quality: source?.quality,
            current: source?.oee,
          }
    ),
    telemetry: {
      pieceCounter:
        toNumber(source?.telemetry?.pieceCounter) ??
        toNumber(source?.production?.pieceCounterAbs) ??
        null,
      cycleTimeMs:
        toNumber(source?.telemetry?.cycleTimeMs) ??
        toNumber(source?.features?.avgCycleTimeMs) ??
        null,
      temperature:
        toNumber(source?.telemetry?.temperature) ??
        toNumber(source?.telemetry?.currentTemperature) ??
        toNumber(source?.features?.avgTemperature) ??
        toNumber(source?.features?.avgTempPontaSolda) ??
        null,
      rpm:
        toNumber(source?.telemetry?.rpm) ??
        toNumber(source?.telemetry?.currentRPM) ??
        toNumber(source?.features?.avgRpm) ??
        toNumber(source?.features?.avgCorrenteArco) ??
        null,
      torque:
        toNumber(source?.telemetry?.torque) ??
        toNumber(source?.telemetry?.currentTorque) ??
        toNumber(source?.features?.avgTorque) ??
        toNumber(source?.features?.avgPressaoGas) ??
        null,
    },
  };
};

const mean = (arr) => {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const nums = arr.map((x) => Number(x)).filter((x) => Number.isFinite(x));
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
};

const nullableMean = (arr) => {
  const nums = (Array.isArray(arr) ? arr : [])
    .map((value) => toNumber(value, null))
    .filter((value) => Number.isFinite(value));
  return nums.length
    ? Number((nums.reduce((sum, value) => sum + value, 0) / nums.length).toFixed(4))
    : null;
};

const stddev = (arr) => {
  if (!Array.isArray(arr) || arr.length < 2) return 0;
  const nums = arr.map((x) => Number(x)).filter((x) => Number.isFinite(x));
  if (nums.length < 2) return 0;
  const avg = mean(nums);
  const variance = nums.reduce((acc, value) => acc + (value - avg) ** 2, 0) / nums.length;
  return Math.sqrt(variance);
};

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const getHistorySeries = (history, key) =>
  (history || [])
    .map((item) => toNumber(item?.[key]))
    .filter((value) => Number.isFinite(value));

const getLinearSlope = (series) => {
  if (!Array.isArray(series) || series.length < 2) return 0;
  const y = series.map((value) => Number(value)).filter((value) => Number.isFinite(value));
  if (y.length < 2) return 0;
  const n = y.length;
  const xMean = (n - 1) / 2;
  const yMean = mean(y);
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    const xDelta = i - xMean;
    numerator += xDelta * (y[i] - yMean);
    denominator += xDelta * xDelta;
  }
  if (!denominator) return 0;
  return numerator / denominator;
};

const getSignChanges = (series) => {
  if (!Array.isArray(series) || series.length < 3) return 0;
  let changes = 0;
  let previousSign = 0;
  for (let i = 1; i < series.length; i += 1) {
    const delta = toNumber(series[i], 0) - toNumber(series[i - 1], 0);
    const sign = delta > 0 ? 1 : delta < 0 ? -1 : 0;
    if (sign && previousSign && sign !== previousSign) changes += 1;
    if (sign) previousSign = sign;
  }
  return changes;
};

const getChronicLossSummary = (recentHistory) => {
  const availabilityMean = mean(getHistorySeries(recentHistory, 'systemAvailability'));
  const performanceMean = mean(getHistorySeries(recentHistory, 'systemPerformance'));
  const qualityMean = mean(getHistorySeries(recentHistory, 'systemQuality'));

  const losses = [
    { key: 'availability', score: clamp01(1 - availabilityMean) },
    { key: 'performance', score: clamp01(1 - performanceMean) },
    { key: 'quality', score: clamp01(1 - qualityMean) },
  ].sort((a, b) => b.score - a.score);

  const dominant = losses[0] || { key: null, score: 0 };
  const chronic = dominant.score >= 0.12 ? dominant.key : null;

  return {
    dominantChronicLoss: chronic,
    lossScores: {
      availability: Number((losses.find((item) => item.key === 'availability')?.score || 0).toFixed(4)),
      performance: Number((losses.find((item) => item.key === 'performance')?.score || 0).toFixed(4)),
      quality: Number((losses.find((item) => item.key === 'quality')?.score || 0).toFixed(4)),
    },
  };
};

const buildSystemLearning = (learningHistory) => {
  const history = Array.isArray(learningHistory) ? learningHistory.filter(Boolean) : [];
  const current = history.at(-1) || null;

  if (!current) {
    return {
      learningState: 'insufficient_history',
      learningPattern: 'insufficient_history',
      confidence: 0,
      globalDriftScore: 0,
      predictedSystemOEE: null,
      dominantChronicLoss: null,
      cpsContributionRanking: [],
      recommendation: 'Collect more OEE history for system-level learning.',
      derivedLearning: {
        pattern: 'insufficient_history',
        confidence: 0,
      },
      systemEvidence: {
        dominantSignals: [],
      },
      learningConsensus: null,
      fleetDriftIndex: 0,
      fleetAnomalyIndex: 0,
      stabilityIndex: null,
      supportingSignals: [],
      riskDrivers: [],
      historySummary: {
        samples: history.length,
      },
    };
  }

  const recentWindow = history.slice(-SYSTEM_LEARNING_WINDOW_SIZE);
  const baselineWindow = history.slice(-12, -SYSTEM_LEARNING_WINDOW_SIZE);
  const fullOeeSeries = getHistorySeries(history, 'systemOEE');
  const recentOeeSeries = getHistorySeries(recentWindow, 'systemOEE');
  const baselineOeeSeries = getHistorySeries(baselineWindow, 'systemOEE');

  const recentMeanOee = mean(recentOeeSeries);
  const baselineMeanOee = baselineOeeSeries.length ? mean(baselineOeeSeries) : recentMeanOee;
  const drift = recentMeanOee - baselineMeanOee;
  const slope = getLinearSlope(recentOeeSeries);
  const volatility = stddev(recentOeeSeries);
  const signChanges = getSignChanges(recentOeeSeries);

  const { dominantChronicLoss, lossScores } = getChronicLossSummary(recentWindow);

  let learningPattern = 'stable_system';
  let learningState = 'stable';

  if (recentOeeSeries.length < 3) {
    learningPattern = 'insufficient_history';
    learningState = 'learning';
  } else if (signChanges >= 2 && volatility >= 0.035) {
    learningPattern = 'unstable_oscillation';
    learningState = 'unstable';
  } else if (drift <= -0.03 || slope <= -0.01) {
    learningPattern = 'degrading_system';
    learningState = 'degrading';
  } else if (drift >= 0.02 || slope >= 0.01) {
    learningPattern = 'recovering_system';
    learningState = 'recovering';
  } else if (dominantChronicLoss === 'availability') {
    learningPattern = 'chronic_availability_loss';
    learningState = 'attention';
  } else if (dominantChronicLoss === 'performance') {
    learningPattern = 'chronic_performance_loss';
    learningState = 'attention';
  } else if (dominantChronicLoss === 'quality') {
    learningPattern = 'chronic_quality_loss';
    learningState = 'attention';
  }

  const lastOee = toNumber(fullOeeSeries.at(-1), toNumber(current.systemOEE, null));
  const prevOee = toNumber(fullOeeSeries.at(-2), lastOee);
  const projectedStep = recentOeeSeries.length >= 2 ? slope : lastOee - prevOee;
  const predictedSystemOEE =
    lastOee === null ? null : Number(clamp01(lastOee + projectedStep).toFixed(4));

  const globalDriftScore = Number(
    clamp01(Math.abs(drift) * 8 + Math.abs(slope) * 10 + volatility * 6).toFixed(4)
  );

  const cpsContributionRanking = (current?.cpsMetrics || [])
    .map((item) => {
      const availabilityLoss = clamp01(1 - toNumber(item?.availability, 0));
      const performanceLoss = clamp01(1 - toNumber(item?.performance, 0));
      const qualityLoss = clamp01(1 - toNumber(item?.quality, 0));
      const oeeLoss = clamp01(1 - toNumber(item?.oee, 0));
      const score = Number(
        (
          oeeLoss * 0.4 +
          availabilityLoss * 0.2 +
          performanceLoss * 0.2 +
          qualityLoss * 0.2
        ).toFixed(4)
      );

      return {
        cpsId: normalizeCpsId(item?.cpsId),
        cpsName: item?.cpsName || null,
        score,
        oee: toNumber(item?.oee, null),
        availability: toNumber(item?.availability, null),
        performance: toNumber(item?.performance, null),
        quality: toNumber(item?.quality, null),
        dominantLoss:
          availabilityLoss >= performanceLoss && availabilityLoss >= qualityLoss
            ? 'availability'
            : performanceLoss >= availabilityLoss && performanceLoss >= qualityLoss
              ? 'performance'
              : 'quality',
      };
    })
    .filter((item) => item?.cpsId)
    .sort((a, b) => b.score - a.score);

  let recommendation =
    'Maintain monitoring of aggregated OEE indicators and preserve current operating discipline.';
  if (learningPattern === 'degrading_system') {
    recommendation =
      'Investigate the recent decline in system OEE and prioritize the CPS with the highest contribution to aggregated loss.';
  } else if (learningPattern === 'recovering_system') {
    recommendation =
      'Preserve the recent recovery actions and verify whether the OEE improvement remains stable over the next window.';
  } else if (learningPattern === 'unstable_oscillation') {
    recommendation =
      'Reduce variability in handoff and execution because the system OEE is oscillating across consecutive windows.';
  } else if (learningPattern === 'chronic_availability_loss') {
    recommendation =
      'Availability is the persistent systemic loss driver; prioritize downtime reduction and continuity of operation.';
  } else if (learningPattern === 'chronic_performance_loss') {
    recommendation =
      'Performance is the persistent systemic loss driver; prioritize throughput stability and execution-rate recovery.';
  } else if (learningPattern === 'chronic_quality_loss') {
    recommendation =
      'Quality is the persistent systemic loss driver; prioritize defect reduction and conformance stabilization.';
  }

  const confidence = Number(
    clamp01(
      0.35 +
        Math.min(history.length, 12) / 20 +
        (recentOeeSeries.length >= 5 ? 0.15 : recentOeeSeries.length / 40) +
        (baselineOeeSeries.length >= 4 ? 0.1 : 0) +
        (learningPattern !== 'insufficient_history' ? 0.1 : 0)
    ).toFixed(2)
  );

  const dominantSignals = [
    `drift=${drift.toFixed(4)}`,
    `slope=${slope.toFixed(4)}`,
    `volatility=${volatility.toFixed(4)}`,
    `dominant_loss=${dominantChronicLoss || 'none'}`,
  ];

  const supportingSignals = [
    `recent_mean_oee=${recentMeanOee.toFixed(4)}`,
    `baseline_mean_oee=${baselineMeanOee.toFixed(4)}`,
    `sign_changes=${signChanges}`,
  ];

  const riskDrivers = dominantChronicLoss
    ? [`persistent_${dominantChronicLoss}_loss`, globalDriftScore >= 0.35 ? 'system_drift' : null]
    : [globalDriftScore >= 0.35 ? 'system_drift' : null, volatility >= 0.035 ? 'oee_volatility' : null]
        .filter(Boolean);

  return {
    learningState,
    learningPattern,
    confidence,
    globalDriftScore,
    predictedSystemOEE,
    dominantChronicLoss,
    cpsContributionRanking,
    recommendation,
    derivedLearning: {
      pattern: learningPattern,
      confidence,
      drift: globalDriftScore,
      dominantChronicLoss,
    },
    systemEvidence: {
      dominantSignals,
      drift,
      slope,
      volatility,
      signChanges,
      chronicLossScores: lossScores,
    },
    learningConsensus: dominantChronicLoss ? `loss_${dominantChronicLoss}` : learningPattern,
    fleetDriftIndex: globalDriftScore,
    fleetAnomalyIndex: Number(clamp01(volatility * 10).toFixed(4)),
    stabilityIndex: Number(clamp01(1 - volatility * 8 - Math.abs(slope) * 10).toFixed(4)),
    supportingSignals,
    riskDrivers,
    historySummary: {
      samples: history.length,
      recentMeanOEE: Number(recentMeanOee.toFixed(4)),
      baselineMeanOEE: Number(baselineMeanOee.toFixed(4)),
      volatility: Number(volatility.toFixed(4)),
    },
  };
};

const parseFeatureStateTopic = (base, incoming) => {
  const baseNorm = normalizeTopic(base);
  const incNorm = normalizeTopic(incoming);

  if (!(incNorm === baseNorm || incNorm.startsWith(`${baseNorm}/`))) return null;

  const rel = incNorm.slice(baseNorm.length).replace(/^\/+/, '');
  const parts = rel.split('/');

  if (parts.length >= 3 && parts[0] === 'feat' && parts[2] === '$state') {
    return { featKey: parts[1], plant: null };
  }

  if (parts.length >= 4 && parts[1] === 'feat' && parts[3] === '$state') {
    return { featKey: parts[2], plant: parts[0] };
  }

  return null;
};
const canonicalOperationMode = (mode) => {
  const value = String(mode ?? '').trim().toLowerCase();
  if (value === 'active' || value === 'run' || value === 'running') return 'running';
  if (value === 'stop' || value === 'stopped' || value === 'paused' || value === 'inactive') {
    return 'stopped';
  }
  if (value === 'maintenance') return 'maintenance';
  if (value === 'unplug' || value === 'unplugged') return 'unplugged';
  if (value === 'return' || value === 'returning') return 'returning';
  return value;
};

const isRuntimeOperationMode = (mode) =>
  ['running', 'stopped', 'maintenance', 'unplugged', 'returning'].includes(
    canonicalOperationMode(mode)
  );

const normalizeOperationMode = (cps) =>
  canonicalOperationMode(
    cps?.operationalData?.operationMode ??
      cps?.operationalState ??
      cps?.operationMode ??
      cps?.operationalMode ??
      cps?.globalState?.state ??
      cps?.globalState?.status ??
      ''
  );

const getCanonicalOperationalState = (cps) =>
  canonicalOperationMode(
    cps?.operationalState ??
      cps?.globalState?.state ??
      cps?.globalState?.status ??
      cps?.status ??
      ''
  );

const mapOperationalStateToDisplayStatus = (operationalState) => {
  const state = canonicalOperationMode(operationalState);
  if (state === 'running') return 'Rodando';
  if (state === 'maintenance') return 'Maintenance';
  if (state === 'unplugged') return 'Unplugged';
  if (state === 'returning') return 'Returning';
  if (state === 'stopped') return 'Parado';
  return state || 'Parado';
};

const getCpsLifecyclePhase = (cps) =>
  String(
    cps?.lifecyclePhase ??
      cps?.lifecycle?.phase ??
      cps?.lifecycle?.currentPhase ??
      cps?.currentLifecyclePhase ??
      cps?.currentPhase ??
      ''
  )
    .trim()
    .toLowerCase();

const isCpsInPlay = (cps) => getCpsLifecyclePhase(cps) === 'play';

const isCpsOperationallyRunning = (cps) =>
  isCpsInPlay(cps) && getCanonicalOperationalState(cps) === 'running';

const NON_RUNNING_OPERATIONAL_STATES = new Set([
  'stopped',
  'maintenance',
  'unplugged',
  'returning',
]);

const isCpsExplicitlyNonRunning = (cps) =>
  isCpsInPlay(cps) && NON_RUNNING_OPERATIONAL_STATES.has(normalizeOperationMode(cps));

const canIngestCognitivePayload = (cps) =>
  isCpsInPlay(cps) && !isCpsExplicitlyNonRunning(cps);

const isCurrentCpsLai1OperationalOee = ({ topic, payload, normalized, owner }) => {
  if (normalizeTopic(topic) !== 'cpslai1/oee') return false;
  if (!owner || normalizeCpsId(owner?.id ?? owner?.cpsId) !== 'cpslai1') return false;
  if (normalizeCpsId(normalized?.cpsId) !== 'cpslai1') return false;
  if (String(normalized?.calculationState || '').toUpperCase() !== 'OPERATIONAL_OEE_PROXY') {
    return false;
  }
  if (!isCpsInPlay(owner)) return false;

  const disconnectedState = canonicalOperationMode(
    owner?.operationalState ?? owner?.globalState?.state ?? owner?.status
  );
  if (['unplugged', 'offline', 'disconnected'].includes(disconnectedState)) return false;

  const timestamp = payload?.ts ?? payload?.timestamp;
  if (normalizeSnapshotTimestamp(timestamp) === null) return false;

  return ['current', 'availability', 'performance', 'quality'].every((field) => {
    const value = toNumber(normalized?.oee?.[field]);
    return value !== null && value >= 0 && value <= 1;
  });
};

const lifecycleWithPhase = (cps, phase) => ({
  ...(cps?.lifecycle || {}),
  currentPhase: phase,
  phase,
});

const getGovernanceStatus = (cps) =>
  normalizeGovernanceStatus(cps?.governanceStatus || cps?.governanceProfile?.status);

const governanceWithProfile = (cps, profile) => ({
  ...(cps || {}),
  governanceProfile: profile || cps?.governanceProfile || null,
  governanceStatus:
    profile?.status || cps?.governanceStatus || GOVERNANCE_STATUS.NOT_DEFINED,
});

const getRegistryCpsForEntry = (entry, registrySnapshot = {}) => {
  const keys = [
    entry?.cpsId,
    entry?.baseTopic,
    entry?.cpsName,
    entry?.history?.at?.(-1)?.cpsId,
    entry?.history?.at?.(-1)?.baseTopic,
    entry?.history?.at?.(-1)?.cpsName,
  ]
    .filter(Boolean)
    .map((value) => normalizeCpsId(value))
    .filter(Boolean);

  return keys
    .map((key) => registrySnapshot[key] || Object.values(registrySnapshot).find((c) => normalizeCpsId(c?.id) === key))
    .find(Boolean) || null;
};

const isKnowledgeEntryInPlay = (entry, registrySnapshot = {}) => {
  const registryCps = getRegistryCpsForEntry(entry, registrySnapshot);
  return isCpsInPlay(registryCps || entry?.history?.at?.(-1) || entry);
};

const getLatestPlaySnapshot = (entry) => {
  const history = Array.isArray(entry?.history) ? entry.history : [];
  return [...history].reverse().find((snapshot) => isCpsInPlay(snapshot)) || null;
};

const buildGlobalCpsMetrics = (store, registrySnapshot = {}) => {
  const allCpsEntries = Object.values(store?.cps || {}).filter(Boolean);

  return allCpsEntries
    .filter((entry) => isKnowledgeEntryInPlay(entry, registrySnapshot))
    .map((entry) => {
      const last = getLatestPlaySnapshot(entry);
      if (!last) return null;

      return {
        cpsId: normalizeCpsId(last?.cpsId || entry?.cpsId || entry?.baseTopic),
        cpsName: last?.cpsName || entry?.cpsName || null,
        oee: toNumber(last?.oee?.oee ?? last?.oee?.value ?? last?.oee?.current ?? last?.oee, null),
        availability: toNumber(last?.oee?.availability, null),
        performance: toNumber(last?.oee?.performance, null),
        quality: toNumber(last?.oee?.quality, null),
      };
    })
    .filter((item) => item?.cpsId);
};

const getSubmodelByIdShort = (parsed, idShort) =>
  (parsed?.submodels || []).find((sm) => sm?.idShort === idShort);

const getPropertyValueFromElements = (elements = [], idShort) => {
  const el = (elements || []).find((item) => item?.idShort === idShort);
  return el?.value ?? null;
};
const emptySystemAnalytics = () => ({
  ts: null,
  cpsCount: 0,
  globalOEE: {
    availability: null,
    performance: null,
    quality: null,
    oee: null,
  },
  criticalCPS: null,
  criticalityRanking: [],
  bottleneck: null,
  cascadeEffect: false,
  synchronizationIssue: false,
  bottleneckMigrating: false,
  dominantLosses: [],
  learnedPattern: 'unknown',
  patternLearned: 'unknown',
  systemPattern: 'unknown',
  predictedGlobalOEE: null,
  predictedOeeGlobal: null,
  riskLevel: 'unknown',
  confidence: 0,
  recommendation: 'No recommendation yet.',
  explanation: 'No system-level explanation yet.',
  coordinatorOutput: null,
  systemEvidence: {},
  systemLearningModel: null,
  systemCausality: null,
  systemAnomaly: null,
  systemForecast: null,
  systemReasoning: {},
  crossCpsPatterns: [],
  riskSummary: {},
  recommendedFocus: null,
  actionPlan: {},
  systemState: {},
  coordinationMode: null,
  learningConsensus: null,
  learningState: 'insufficient_history',
  learningPattern: 'insufficient_history',
  globalDriftScore: 0,
  dominantChronicLoss: null,
  cpsContributionRanking: [],
  fleetAnomalyIndex: null,
  fleetDriftIndex: null,
  stabilityIndex: null,
  riskDrivers: [],
  supportingSignals: [],
  derivedLearning: {},
  predictedRisk: {},
  historySummary: {},
  globalSummary: {},
  reasoning: {},
  learning: {},
  synchronization: {},
  lossPropagation: {},
  bottleneckMigration: {},
  generatedAt: null,
  timestamp: null,
  criticalCps: null,
  oee: {
    oee: null,
    current: null,
    average: null,
  },
});

const computeCriticalityFromSnapshot = (snap) => {
  if (!snap) return 0;

  const oee = toNumber(snap?.oee?.oee ?? snap?.oee?.value ?? snap?.oee?.current ?? snap?.oee, 0);
  const availability = toNumber(snap?.oee?.availability, 0);
  const performance = toNumber(snap?.oee?.performance, 0);
  const quality = toNumber(snap?.oee?.quality, 0);

  const cycle = toNumber(
    snap?.operationalData?.cycleTimeMs ??
      snap?.statistics?.cycleTimeMs ??
      snap?.evidence?.cycleTimeMs,
    0
  );

  const temp = toNumber(snap?.operationalData?.currentTemperature, 0);
  const rejectLike = Math.max(0, 1 - quality);

  const normalizedCycle = Math.min(cycle / 10000, 1);
  const normalizedTemp = Math.min(temp / 100, 1);

  const score =
    (1 - oee) * 0.4 +
    (1 - availability) * 0.2 +
    (1 - performance) * 0.15 +
    rejectLike * 0.1 +
    normalizedCycle * 0.1 +
    normalizedTemp * 0.05;

  return Number(score.toFixed(4));
};

const classifyGlobalPattern = (globalOee, cascadeEffect, syncIssue) => {
  if (globalOee >= 0.85 && !cascadeEffect && !syncIssue) return 'stable_high_performance';
  if (globalOee >= 0.6 && !syncIssue) return 'stable_moderate_performance';
  if (cascadeEffect) return 'propagating_loss_pattern';
  if (syncIssue) return 'desynchronization_pattern';
  if (globalOee < 0.6) return 'degraded_global_pattern';
  return 'mixed_operational_pattern';
};

const inferRiskLevel = (globalOee, predictedGlobalOee, topCritical, cascadeEffect) => {
  if (cascadeEffect || topCritical >= 0.7 || globalOee < 0.55) return 'high';
  if ((predictedGlobalOee ?? globalOee) < globalOee || topCritical >= 0.45) return 'medium';
  return 'low';
};

const getDominantLossFromMetrics = ({ availability, performance, quality } = {}) => {
  const losses = [
    { key: 'availability', value: clamp01(1 - toNumber(availability, 0)) },
    { key: 'performance', value: clamp01(1 - toNumber(performance, 0)) },
    { key: 'quality', value: clamp01(1 - toNumber(quality, 1)) },
  ].sort((a, b) => b.value - a.value);

  return losses[0]?.key || 'availability';
};

const getSystemTrend = ({ learningPattern, predictedGlobalOEE, globalOEE, historySummary } = {}) => {
  const pattern = String(learningPattern || '').toLowerCase();
  if (pattern.includes('recovering')) return 'positive';
  if (pattern.includes('unstable') || pattern.includes('oscillation')) return 'unstable';
  if (pattern.includes('degrading') || pattern.includes('degraded')) return 'negative';

  const current = toNumber(globalOEE?.oee ?? globalOEE, null);
  const predicted = toNumber(predictedGlobalOEE, null);
  if (Number.isFinite(current) && Number.isFinite(predicted)) {
    if (predicted < current - 0.01) return 'negative';
    if (predicted > current + 0.01) return 'positive';
  }

  const volatility = toNumber(historySummary?.volatility, 0);
  if (volatility >= 0.035) return 'unstable';
  return 'stable';
};

const getSystemStateFromSignals = ({ trend, riskLevel, anomalyStatus } = {}) => {
  if (trend === 'positive') return 'recovering';
  if (anomalyStatus === 'unstable' || trend === 'unstable') return 'unstable';
  if (riskLevel === 'high' || trend === 'negative') return 'degrading';
  if (riskLevel === 'medium') return 'attention';
  return 'stable';
};

const getStabilityFromSignals = ({ trend, learningPattern, anomalyStatus } = {}) => {
  const pattern = String(learningPattern || '').toLowerCase();
  if (trend === 'positive' || pattern.includes('recovering')) return 'improving';
  if (trend === 'unstable' || anomalyStatus === 'unstable' || pattern.includes('unstable')) {
    return 'unstable';
  }
  if (trend === 'negative' || pattern.includes('degrading') || pattern.includes('degraded')) {
    return 'degrading';
  }
  return 'persistent';
};

const getCpsStateFromSnapshot = (snap) => {
  const pattern = String(
    snap?.learningPattern ||
      snap?.learning?.pattern ||
      snap?.learning?.learned ||
      snap?.features?.learningPattern ||
      ''
  ).toLowerCase();
  const risk = String(snap?.riskLevel || snap?.reasoning?.riskLevel || '').toLowerCase();
  const anomalyStatus = String(snap?.anomaly?.status || '').toLowerCase();
  const oee = toNumber(snap?.oee?.oee ?? snap?.oee?.value ?? snap?.oee?.current ?? snap?.oee, null);

  if (pattern.includes('recovering')) return 'improving';
  if (pattern.includes('unstable') || anomalyStatus === 'unstable') return 'unstable';
  if (pattern.includes('degrading') || risk === 'high' || (Number.isFinite(oee) && oee < 0.55)) {
    return 'degrading';
  }
  if (risk === 'medium' || (Number.isFinite(oee) && oee < 0.75)) return 'attention';
  return 'stable';
};

const getExpectedOee = ({ globalOEE, predictedGlobalOEE, trend } = {}) => {
  const current = toNumber(globalOEE?.oee ?? globalOEE, 0);
  const predicted = toNumber(predictedGlobalOEE, null);
  const fallback =
    trend === 'negative'
      ? current - 0.04
      : trend === 'positive'
        ? current + 0.03
        : trend === 'unstable'
          ? current - 0.02
          : current;
  return Number(clamp01(Number.isFinite(predicted) ? predicted : fallback).toFixed(4));
};

const buildSystemEvidenceList = ({
  globalOEE,
  latest,
  criticalCPS,
  dominantLoss,
  trend,
  learningPattern,
  systemLearning,
  anomalyScore,
}) => {
  const evidence = [];
  const currentOee = toNumber(globalOEE?.oee, 0);
  const availability = toNumber(globalOEE?.availability, 0);
  const performance = toNumber(globalOEE?.performance, 0);
  const quality = toNumber(globalOEE?.quality, 1);
  const degradedCps = (latest || []).filter((snap) => {
    const oee = toNumber(snap?.oee?.oee ?? snap?.oee?.value ?? snap?.oee?.current ?? snap?.oee, 1);
    const risk = String(snap?.riskLevel || snap?.reasoning?.riskLevel || '').toLowerCase();
    const pattern = String(snap?.learningPattern || snap?.learning?.pattern || '').toLowerCase();
    return oee < 0.75 || risk === 'high' || pattern.includes('degrad') || pattern.includes('chronic');
  });

  if (currentOee < 0.75) evidence.push(`global OEE remained below 75% in the last ${SYSTEM_LEARNING_WINDOW_SIZE} windows`);
  if (availability < 0.65) evidence.push(`global availability remained below 65% in the last ${SYSTEM_LEARNING_WINDOW_SIZE} windows`);
  if (performance < 0.75) evidence.push('global performance is below the expected operating band');
  if (quality < 0.95) evidence.push('global quality is below the expected conformance band');
  if (degradedCps.length >= 2) evidence.push('multiple CPS showed simultaneous degradation');
  if (criticalCPS?.cpsId) evidence.push(`${criticalCPS.cpsId} contributed most to the system loss`);
  if (trend === 'negative') evidence.push('global OEE trend is negative across recent windows');
  if (trend === 'unstable' || anomalyScore >= 0.65) evidence.push('system variability increased across recent windows');
  if (String(learningPattern || '').includes('chronic')) {
    evidence.push(`global learning converged to persistent ${dominantLoss} loss`);
  }
  if (systemLearning?.riskDrivers?.length) {
    evidence.push(`learning risk drivers include ${systemLearning.riskDrivers.slice(0, 2).join(' and ')}`);
  }

  return [...new Set(evidence)].slice(0, 8);
};

const buildSystemIntelligence = ({
  latest,
  globalOEE,
  criticalityRanking,
  criticalCPS,
  dominantLosses,
  learnedPattern,
  riskLevel,
  confidence,
  systemLearning,
  cascadeEffect,
  synchronizationIssue,
  predictedGlobalOEE,
}) => {
  const dominantLoss =
    systemLearning?.dominantChronicLoss ||
    dominantLosses?.[0]?.dominantDimension ||
    getDominantLossFromMetrics(globalOEE);
  const learningPattern = systemLearning?.learningPattern || learnedPattern || 'unknown';
  const trend = getSystemTrend({
    learningPattern,
    predictedGlobalOEE: systemLearning?.predictedSystemOEE ?? predictedGlobalOEE,
    globalOEE,
    historySummary: systemLearning?.historySummary,
  });
  const degradedByAvailability = (latest || []).filter(
    (snap) => toNumber(snap?.oee?.availability, 1) < 0.7
  );
  const degradedByPerformance = (latest || []).filter(
    (snap) => toNumber(snap?.oee?.performance, 1) < 0.75
  );
  const highAnomalyCps = (latest || []).filter((snap) => toNumber(snap?.anomaly?.score, 0) >= 0.55);
  const enrichedRanking = (criticalityRanking || [])
    .map((entry) => {
      const snap = (latest || []).find(
        (item) => normalizeCpsId(item?.cpsId || item?.baseTopic) === normalizeCpsId(entry?.cpsId)
      );
      const dominantLossForCps = getDominantLossFromMetrics({
        availability: snap?.oee?.availability,
        performance: snap?.oee?.performance,
        quality: snap?.oee?.quality,
      });
      const localConfidence = toNumber(
        snap?.confidence ?? snap?.reasoning?.confidence ?? snap?.learning?.confidence,
        0.5
      );
      const anomalyBoost = toNumber(snap?.anomaly?.score, 0) * 0.15;
      const riskBoost =
        String(snap?.riskLevel || snap?.reasoning?.riskLevel || '').toLowerCase() === 'high'
          ? 0.08
          : 0;
      const impactScore = clamp01(toNumber(entry?.score, 0) * 0.78 + localConfidence * 0.14 + anomalyBoost + riskBoost);

      return {
        cpsId: entry.cpsId,
        cpsName: entry.cpsName || snap?.cpsName || '',
        baseTopic: entry.baseTopic || snap?.baseTopic || entry.cpsId,
        score: entry.score,
        impactScore: Number(impactScore.toFixed(4)),
        dominantLoss: dominantLossForCps,
        state: getCpsStateFromSnapshot(snap),
      };
    })
    .sort((a, b) => b.impactScore - a.impactScore);
  const relatedCps = enrichedRanking
    .filter((entry) => entry.impactScore >= 0.35 || entry.cpsId === criticalCPS?.cpsId)
    .slice(0, 3)
    .map((entry) => entry.cpsId);
  const affectedCps = relatedCps.length ? relatedCps : enrichedRanking.slice(0, 2).map((entry) => entry.cpsId);

  let probableCause = `${dominantLoss} loss`;
  let causeType = `${dominantLoss}_loss`;
  if (degradedByAvailability.length >= 2) {
    probableCause = 'distributed availability loss';
    causeType = 'multi_cps_degradation';
  } else if (enrichedRanking[0]?.impactScore >= 0.65) {
    probableCause = 'single critical bottleneck';
    causeType = 'single_critical_bottleneck';
  } else if (degradedByPerformance.length >= 2 || dominantLoss === 'performance') {
    probableCause = 'execution slowdown';
    causeType = 'execution_slowdown';
  } else if (synchronizationIssue || highAnomalyCps.length >= 2) {
    probableCause = 'system instability';
    causeType = 'system_instability';
  } else if (cascadeEffect || String(learningPattern).includes('degrad')) {
    probableCause = 'propagating degradation risk';
    causeType = 'propagating_degradation_risk';
  }

  const affectedDimensions = [
    dominantLoss,
    toNumber(globalOEE?.oee, 0) < 0.75 ? 'global_oee' : null,
    toNumber(globalOEE?.availability, 1) < 0.7 ? 'availability' : null,
    toNumber(globalOEE?.performance, 1) < 0.75 ? 'throughput' : null,
    toNumber(globalOEE?.quality, 1) < 0.95 ? 'quality' : null,
  ].filter(Boolean);
  const anomalyScore = Number(
    clamp01(
      Math.max(
        systemLearning?.fleetAnomalyIndex || 0,
        1 - toNumber(globalOEE?.oee, 0),
        enrichedRanking[0]?.impactScore || 0
      )
    ).toFixed(4)
  );
  let anomalyStatus = 'normal';
  if (trend === 'unstable' || synchronizationIssue) anomalyStatus = 'unstable';
  else if (riskLevel === 'high' || toNumber(globalOEE?.oee, 0) < 0.55) anomalyStatus = 'degraded';
  else if (affectedDimensions.length >= 2 || riskLevel === 'medium') anomalyStatus = 'below_normal';
  else if (toNumber(globalOEE?.oee, 0) >= 0.85) anomalyStatus = 'above_normal';

  const systemEvidence = buildSystemEvidenceList({
    globalOEE,
    latest,
    criticalCPS,
    dominantLoss,
    trend,
    learningPattern,
    systemLearning,
    anomalyScore,
  });
  const stability = getStabilityFromSignals({ trend, learningPattern, anomalyStatus });
  const systemState = getSystemStateFromSignals({ trend, riskLevel, anomalyStatus });
  const expectedOEE = getExpectedOee({
    globalOEE,
    predictedGlobalOEE: systemLearning?.predictedSystemOEE ?? predictedGlobalOEE,
    trend,
  });
  const forecastRisk =
    riskLevel === 'high' || anomalyStatus === 'degraded' || expectedOEE < 0.55
      ? 'high'
      : riskLevel === 'medium' || anomalyStatus === 'unstable' || expectedOEE < 0.7
        ? 'medium'
        : 'low';
  const nextState =
    forecastRisk === 'high' && affectedCps.length >= 2
      ? 'coordination_required'
      : String(learningPattern).includes('chronic') && affectedCps.length >= 2
        ? 'maintenance_wave_risk'
        : trend === 'positive'
          ? 'stabilizing'
          : trend === 'unstable'
            ? 'unstable'
            : trend === 'negative'
              ? 'distributed_degradation'
              : 'stabilizing';
  const causalConfidence = Number(
    clamp01(Math.max(toNumber(confidence, 0.5) - 0.02, systemEvidence.length >= 3 ? 0.72 : 0.6)).toFixed(2)
  );

  const systemLearningModel = {
    model: 'multi_cps_system_learning_v1',
    pattern: learningPattern,
    windowSize: SYSTEM_LEARNING_WINDOW_SIZE,
    dominantLoss,
    criticalCps: affectedCps.length ? affectedCps : criticalCPS?.cpsId ? [criticalCPS.cpsId] : [],
    stability,
    confidence: toNumber(confidence, systemLearning?.confidence ?? 0),
    description: `${stability} system pattern driven by ${dominantLoss} loss across critical CPS`,
  };
  const systemCausality = {
    probableCause,
    causeType,
    primaryDriver: enrichedRanking[0]?.cpsId || criticalCPS?.cpsId || null,
    relatedCps: affectedCps,
    causalConfidence,
  };
  const systemAnomaly = {
    score: anomalyScore,
    status: anomalyStatus,
    affectedDimensions: [...new Set(affectedDimensions)],
    affectedCps,
  };
  const systemForecast = {
    nextState,
    timeHorizon: 'short_term',
    risk: forecastRisk,
    confidence: toNumber(confidence, systemLearning?.confidence ?? 0),
    expectedOEE,
  };
  const systemReasoning = {
    systemState,
    dominantLoss,
    primaryIssue:
      causeType === 'multi_cps_degradation'
        ? `distributed ${dominantLoss} loss across critical CPS`
        : `${probableCause} led by ${systemCausality.primaryDriver || 'managed CPS'}`,
    probableCause:
      systemCausality.primaryDriver && causeType !== 'single_critical_bottleneck'
        ? `${causeType.replace(/_/g, ' ')} led by ${systemCausality.primaryDriver}`
        : probableCause,
    trend,
    confidence: toNumber(confidence, systemLearning?.confidence ?? 0),
    executiveInterpretation:
      systemState === 'stable'
        ? 'system operation remains stable with no dominant multi-CPS degradation'
        : `system ${systemState} behavior is driven by ${dominantLoss} losses concentrated in critical CPS`,
    recommendation:
      affectedCps.length >= 2
        ? `prioritize stabilization of ${affectedCps.join(' and ')} before broader optimization actions`
        : systemCausality.primaryDriver
          ? `prioritize stabilization of ${systemCausality.primaryDriver} before broader optimization actions`
          : 'maintain system monitoring and continue coordinated supervision',
  };

  return {
    systemLearningModel,
    systemEvidence,
    systemCausality,
    criticalityRanking: enrichedRanking,
    systemAnomaly,
    systemForecast,
    systemReasoning,
    trend,
  };
};


export const systemAnalyticsOperations = Object.freeze({
  buildGlobalCpsMetrics,
  keepManagedValue,
  isKnowledgeEntryInPlay,
  emptySystemAnalytics,
  getLatestPlaySnapshot,
  nullableMean,
  filterContributionRanking,
  computeCriticalityFromSnapshot,
  toNumber,
  normalizeManagedArrayEntries,
  mean,
  classifyGlobalPattern,
  inferRiskLevel,
  normalizeSystemAnalytics,
  nowTs,
  clampArray,
  buildSystemLearning,
  buildSystemIntelligence,
});
