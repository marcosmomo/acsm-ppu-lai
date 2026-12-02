import { isGovernanceEpisode } from './experienceRetrieval.mjs';

const asObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const asArray = (value) => Array.isArray(value) ? value : [];
const text = (value) => String(value ?? '').trim();
const normalizeCpsId = (value) => text(value).toLowerCase().replace(/[^a-z0-9]/g, '');
const first = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
export const SYSTEMIC_HCM_CPS_IDS = Object.freeze(['cpslai1', 'cpslai2', 'cpslai3']);
export const ASSOCIATABLE_COGNITIVE_KNOWLEDGE_SOURCES = Object.freeze(['level1', 'learning', 'reasoning']);
const associatableCognitiveKnowledgeSources = new Set(ASSOCIATABLE_COGNITIVE_KNOWLEDGE_SOURCES);
export const isAssociatableCognitiveKnowledgeSource = (source) =>
  associatableCognitiveKnowledgeSources.has(text(source).toLowerCase());

const pick = (source, keys) => Object.fromEntries(
  keys.filter((key) => source[key] !== undefined && source[key] !== null && source[key] !== '')
    .map((key) => [key, source[key]])
);

const SUMMARY_FIELDS = [
  'state', 'status', 'trend', 'pattern', 'learningPattern', 'dominantLoss', 'probableCause',
  'cause', 'risk', 'riskLevel', 'confidence', 'value', 'predictedValue', 'horizon', 'recommendation',
  'text', 'summary', 'eventId', 'decisionId', 'effectivenessId', 'oee', 'availability', 'performance', 'quality', 'health', 'healthValue',
  'prediction', 'forecast', 'model', 'classification', 'evidenceStatus', 'scenario', 'source',
  'reference', 'interval', 'evidenceReferences', 'evidenceProvenance', 'references', 'provenance', 'contributor',
  'observedBy', 'contributedBy', 'observation', 'result', 'action', 'rationale', 'decidedBy',
  'identitySource', 'trust', 'authenticated', 'expectedGain', 'beforeMetrics', 'afterMetrics',
  'beforeGlobalOEE', 'afterGlobalOEE', 'globalOEEGain', 'oeeGain', 'availabilityGain',
  'performanceGain', 'qualityGain', 'effectiveness', 'experienceLearned', 'notes',
];

const compactValue = (value, depth = 0) => {
  if (depth > 3 || value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    const result = value.slice(0, 30).map((entry) => compactValue(entry, depth + 1)).filter((entry) => entry !== undefined);
    return result.length ? result : undefined;
  }
  if (typeof value !== 'object') return typeof value === 'string' ? value.slice(0, 1200) : value;
  const output = {};
  Object.entries(value).slice(0, 40).forEach(([key, entry]) => {
    const compact = compactValue(entry, depth + 1);
    if (compact !== undefined) output[key] = compact;
  });
  return Object.keys(output).length ? output : undefined;
};

const compactSummary = (value) => {
  if (typeof value === 'string') return value.trim() ? { text: value.trim().slice(0, 1200) } : {};
  if (typeof value === 'number' || typeof value === 'boolean') return { value };
  const source = asObject(value);
  return compactValue(pick(source, SUMMARY_FIELDS)) || {};
};

const eventSummary = (event) => ({
  eventId: text(event?.eventId) || null,
  timestamp: text(event?.timestamp) || null,
  ...compactSummary(event?.content ?? event),
});

const evidenceReferences = (knowledge, episode, events, effectiveness) => {
  const refs = [
    asObject(knowledge?.originalKnowledge).provenance?.evidenceReferences,
    asObject(knowledge?.originalKnowledge).provenance?.references,
    asObject(knowledge?.originalKnowledge).evidenceReferences,
    episode?.contextSnapshot?.evidenceReferences,
    ...events.map((event) => asObject(event?.content).provenance?.evidenceReferences),
    ...asArray(effectiveness).map((entry) => asObject(entry?.evidenceProvenance)),
  ];
  const unique = new Map();
  refs.flatMap((value) => Array.isArray(value) ? value : value ? [value] : [])
    .map((reference) => typeof reference === 'string' ? reference.slice(0, 1200) : compactValue(reference))
    .filter(Boolean)
    .forEach((reference) => unique.set(JSON.stringify(reference), reference));
  return [...unique.values()];
};

/**
 * Build a compact, episode-scoped projection. A knowledge item is eligible only
 * when the local HCM store explicitly links it to this exact, finalized episode.
 */
export const projectSystemicHcmKnowledge = ({ episode, knowledgeItem } = {}) => {
  const episodeId = text(episode?.episodeId);
  const knowledgeId = text(knowledgeItem?.knowledgeId);
  const cpsId = normalizeCpsId(episode?.targetCps || episode?.cpsId);
  if (!episodeId || !knowledgeId || text(knowledgeItem?.episodeId) !== episodeId) return null;
  if (!SYSTEMIC_HCM_CPS_IDS.includes(cpsId) || normalizeCpsId(knowledgeItem?.cpsId) !== cpsId) return null;
  if (!isAssociatableCognitiveKnowledgeSource(knowledgeItem?.source)) return null;
  if (!['closed', 'timeout'].includes(text(episode?.status).toLowerCase())) return null;

  const events = asArray(episode?.events).filter((event) => event?.episodeId === episodeId);
  if (isGovernanceEpisode(episode, events)) return null;

  const original = asObject(knowledgeItem.originalKnowledge);
  const provenance = compactValue(first(original.provenance, original.knowledge?.provenance, {})) || {};
  const episodeDecisions = asArray(episode?.decisions)
    .filter((decision) => decision?.episodeId === episodeId)
    .map(eventSummary);
  const observations = events.filter((event) => event.eventType === 'human_observation').map(eventSummary);
  const feedback = events.filter((event) => event.eventType === 'feedback').map(eventSummary);
  const effectiveness = asArray(episode?.effectiveness)
    .filter((entry) => entry?.episodeId === episodeId)
    .map(eventSummary);
  const latestEffectiveness = effectiveness.at(-1) || null;

  return {
    schemaVersion: '1.0',
    identity: { cpsId, episodeId, knowledgeId },
    origin: {
      store: 'local_hcm',
      episodeStatus: text(episode.status),
      episodeStartedAt: text(episode.startedAt) || null,
      episodeClosedAt: text(episode.closedAt) || null,
      knowledgeSource: text(knowledgeItem.source) || null,
      knowledgeCreatedAt: text(knowledgeItem.createdAt || knowledgeItem.timestamp) || null,
    },
    provenance,
    evidenceReferences: evidenceReferences(knowledgeItem, episode, events, episode?.effectiveness),
    cognitive: {
      learning: compactSummary(original.learning),
      reasoning: compactSummary(original.reasoning),
      prediction: compactSummary(original.prediction),
      recommendation: compactSummary(original.recommendation),
    },
    human: { observations, decisions: episodeDecisions, feedback },
    effectiveness: latestEffectiveness,
  };
};

export const isExplicitlyAssociatedSystemicKnowledge = ({ episode, knowledgeItem } = {}) =>
  Boolean(projectSystemicHcmKnowledge({ episode, knowledgeItem }));
