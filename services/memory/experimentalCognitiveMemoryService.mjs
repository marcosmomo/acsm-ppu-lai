import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  finalizeEpisodeWithoutEffectiveness,
  getEpisode,
  listEffectiveness,
  listEpisodes,
  listKnowledgeItems,
  openEpisode,
  registerEvent,
  registerKnowledgeItem,
  runWithHcmRepositoryPath,
} from './cognitiveEpisodicMemoryService.js';
import { getCpsLai1HumanReviewScenarios } from '../governance/cpsLai1HumanReviewExperiment.mjs';

export const EXPERIMENTAL_HCM_STORE = path.resolve(
  process.env.EXPERIMENTAL_HCM_STORE_PATH || path.join(process.cwd(), 'data', 'hcm-experimental-cpslai1.json')
);
const EXPERIMENT_ROOT = path.join(process.cwd(), 'services', 'cps-lai-01-cognitive', 'experiments');
const GOVERNANCE_REPORT = path.join(EXPERIMENT_ROOT, 'selective-governance-historical-replay-v1', 'governance-comparative-report.json');
const HUMAN_REVIEWS = path.join(EXPERIMENT_ROOT, 'human-in-the-loop-v1', 'human-reviews.json');

const hashId = (prefix, value) => `${prefix}-${crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 20)}`;
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const scope = (operation) => runWithHcmRepositoryPath(EXPERIMENTAL_HCM_STORE, operation);
const projectResult = (kind, result = {}) => {
  const common = {
    contractVersion: result.contractVersion,
    cpsId: result.cpsId,
    timestamp: result.timestamp,
    modelVersion: result.modelVersion,
    modelStatus: result.modelStatus,
  };
  if (kind === 'learning') return { ...common, modelId: result.modelId, learningMethod: result.learningMethod, evidenceCount: result.evidenceCount, trainingPeriod: result.trainingPeriod, evidenceReferences: result.evidenceReferences, methodologicalLimitations: result.methodologicalLimitations };
  if (kind === 'reasoning') return { ...common, reasoningId: result.reasoningId, reasoningState: result.reasoningState, observedValues: result.observedValues, referenceValues: result.referenceValues, deviations: result.deviations, evidence: result.evidence, interpretation: result.interpretation, limitations: result.limitations };
  if (kind === 'prediction') return { ...common, predictionId: result.predictionId, predictionState: result.predictionState, horizon: result.horizon, predictions: result.predictions, evidence: result.evidence, limitations: result.limitations };
  return { ...result };
};

const computationalProvenance = (mode, evidenceOrigin, reference, timestamp) => ({
  classification: mode === 'SYNTHETIC_TEST' ? 'SYNTHETIC_TEST' : 'HISTORICAL_REPLAY',
  evidenceOrigin,
  contributionOrigin: 'COMPUTATIONAL',
  operationalKnowledgeEligible: false,
  reference,
  timestamp,
});

const humanContribution = (review) => ({
  ...review,
  contributionType: 'human',
  contributor: {
    subject: review.reviewerId,
    identitySource: 'DECLARED_EXPERIMENT_RECORD',
    trust: 'DECLARED',
    authenticated: false,
  },
  provenance: {
    classification: 'HUMAN',
    contributionOrigin: 'HUMAN',
    assertionStatus: 'DECLARED_KNOWLEDGE_NOT_PHYSICAL_FACT',
    reference: review.humanReviewId,
    timestamp: review.reviewedAt,
  },
});

const buildSources = async () => {
  const governance = readJson(GOVERNANCE_REPORT);
  const reviews = readJson(HUMAN_REVIEWS).reviews.filter((item) => item.reviewStatus === 'COMPLETED');
  const scenarios = await getCpsLai1HumanReviewScenarios();
  const historical = governance.contracts.map((contract) => {
    const evaluations = governance.evaluations.filter((item) => item.recommendationId === contract.recommendationId);
    const reference = evaluations[0] || {};
    const recommendation = {
      ...contract,
      modelVersion: reference.learningModelVersion,
      timestamp: reference.originalRecommendationTimestamp,
      reasoningId: reviews.find((item) => item.recommendationId === contract.recommendationId)?.cognitiveReferences?.reasoningId,
      predictionId: reviews.find((item) => item.recommendationId === contract.recommendationId)?.cognitiveReferences?.predictionId,
    };
    return {
    mode: 'HISTORICAL_REPLAY',
    recommendation,
    events: [
      { kind: 'learning', experimentalTime: reference.experimentalTime, sourceTimestamp: reference.sourceTimestamp, result: {
        cpsId: 'cpslai1', modelVersion: reference.learningModelVersion,
        timestamp: reference.originalRecommendationTimestamp,
        learningMethod: 'HISTORICAL_REPLAY_EXISTING_MODEL_SNAPSHOT',
      } },
      { kind: 'reasoning', experimentalTime: reference.experimentalTime, sourceTimestamp: reference.sourceTimestamp, result: {
        cpsId: 'cpslai1', reasoningId: recommendation.reasoningId,
        modelVersion: reference.learningModelVersion, timestamp: reference.sourceTimestamp,
      } },
      { kind: 'prediction', experimentalTime: reference.experimentalTime, sourceTimestamp: reference.sourceTimestamp, result: {
        cpsId: 'cpslai1', predictionId: recommendation.predictionId,
        modelVersion: reference.learningModelVersion, timestamp: reference.sourceTimestamp,
      } },
      { kind: 'recommendation', result: recommendation, experimentalTime: reference.experimentalTime, sourceTimestamp: reference.sourceTimestamp },
    ],
    governance: evaluations,
    reviews: reviews.filter((item) => item.recommendationId === contract.recommendationId),
    sourceTimestamp: reference.sourceTimestamp,
    experimentalTime: reference.experimentalTime,
    evidenceOrigin: reference.evidenceOrigin,
    sourceExperimentId: reference.sourceExperimentId,
  }; });
  const syntheticScenario = scenarios.find((item) => item.executionMode === 'SYNTHETIC_TEST');
  const syntheticReviews = reviews.filter((item) => item.executionMode === 'SYNTHETIC_TEST');
  return [...historical, {
    mode: 'SYNTHETIC_TEST',
    recommendation: syntheticScenario.recommendation,
    events: [{ kind: 'recommendation', result: syntheticScenario.recommendation }],
    governance: [{ ...syntheticScenario.governance, experimentalProfileId: syntheticScenario.governanceProfile?.id || syntheticReviews[0]?.governanceProfile?.profileId, experimentalProfileVersion: syntheticReviews[0]?.governanceProfile?.profileVersion }],
    reviews: syntheticReviews,
    sourceTimestamp: syntheticScenario.sourceTimestamp,
    experimentalTime: syntheticScenario.experimentalTime,
    evidenceOrigin: 'SYNTHETIC_TEST',
    sourceExperimentId: syntheticScenario.sourceExperimentId,
    scenario: syntheticScenario,
  }];
};

export const integrateExperimentalCognitiveEpisodes = async () => {
  const sources = await buildSources();
  return scope(() => {
    let created = 0;
    let reused = 0;
    const episodeIds = [];
    for (const source of sources) {
      const recommendationId = source.recommendation.recommendationId;
      const episodeId = hashId('hcm-exp-cpslai1', `${source.mode}:${recommendationId}`);
      episodeIds.push(episodeId);
      const opened = openEpisode({
        episodeId,
        trigger: source.mode === 'SYNTHETIC_TEST' ? 'synthetic_human_review' : 'historical_cognitive_recommendation',
        source: 'hcm',
        targetCps: 'cpslai1',
        startedAt: source.sourceTimestamp || source.experimentalTime,
        displayName: `${source.mode}: ${recommendationId}`,
        modality: source.mode,
        knowledgeOrigin: source.mode === 'SYNTHETIC_TEST' ? 'SYNTHETIC_TEST' : 'LIVE_PHYSICAL_VIA_HISTORICAL_REPLAY',
        recommendation: source.recommendation.action || source.recommendation.recommendationState,
        contextSnapshot: {
          cpsId: 'cpslai1',
          experimental: true,
          modality: source.mode,
          evidenceOrigin: source.evidenceOrigin,
          sourceExperimentId: source.sourceExperimentId,
          recommendationId,
          authorizationStatus: 'NOT_AUTHORIZED',
          executionStatus: 'NOT_EXECUTED',
          effectivenessStatus: 'NOT_EVALUATED',
          provenance: computationalProvenance(source.mode, source.evidenceOrigin, source.sourceExperimentId, source.sourceTimestamp),
        },
      });
      if (opened.episode.status === 'closed') {
        reused += 1;
        continue;
      }
      created += 1;
      const computational = Object.fromEntries(source.events.map((event) => [event.kind, projectResult(event.kind, event.result)]));
      registerKnowledgeItem({
        cpsId: 'cpslai1', source: 'level1', episodeId,
        timestamp: source.experimentalTime,
        originalKnowledge: {
          episodeIdentity: { episodeId, recommendationId, modality: source.mode },
          ...computational,
          governanceEvaluations: source.governance,
          provenance: computationalProvenance(source.mode, source.evidenceOrigin, source.sourceExperimentId, source.sourceTimestamp),
          operationalKnowledgeEligible: false,
        },
      });
      for (const event of source.events) {
        if (!['learning', 'reasoning', 'prediction', 'recommendation'].includes(event.kind)) continue;
        registerEvent({
          eventId: hashId('hcm-exp-event', `${episodeId}:${event.kind}`), episodeId,
          source: 'cps', eventType: event.kind,
          timestamp: event.result?.timestamp || event.experimentalTime || source.experimentalTime,
          content: { ...projectResult(event.kind, event.result), provenance: computationalProvenance(source.mode, source.evidenceOrigin, source.sourceExperimentId, event.sourceTimestamp || source.sourceTimestamp) },
        });
      }
      source.governance.forEach((evaluation, index) => registerEvent({
        eventId: hashId('hcm-exp-governance', `${episodeId}:${evaluation.policyCondition || index}`), episodeId,
        source: 'hcm', eventType: 'governance_check', timestamp: evaluation.experimentalTime || source.experimentalTime,
        content: {
          ...evaluation,
          actionAuthorization: 'NOT_AUTHORIZED', executionStatus: 'NOT_EXECUTED',
          provenance: computationalProvenance(source.mode, source.evidenceOrigin, 'selective-governance-historical-replay-v1', evaluation.experimentalTime || source.experimentalTime),
        },
      }));
      source.reviews.forEach((review) => registerEvent({
        eventId: review.humanReviewId, episodeId, source: 'acsm1', eventType: 'human_observation',
        contributionType: 'human', observedBy: review.reviewerId, timestamp: review.reviewedAt,
        content: humanContribution(review),
      }));
      finalizeEpisodeWithoutEffectiveness(episodeId, {
        closedAt: source.reviews.at(-1)?.reviewedAt || source.experimentalTime,
        authorizationStatus: 'NOT_AUTHORIZED', executionStatus: 'NOT_EXECUTED', effectivenessStatus: 'NOT_EVALUATED',
      });
    }
    return { ok: true, repository: EXPERIMENTAL_HCM_STORE, created, reused, total: sources.length, episodeIds };
  });
};

export const listExperimentalEpisodes = (filters = {}) => scope(() => listEpisodes(filters));
export const getExperimentalEpisode = (episodeId) => scope(() => getEpisode(episodeId));
export const listExperimentalKnowledge = (filters = {}) => scope(() => listKnowledgeItems(filters));
export const listExperimentalEffectiveness = (filters = {}) => scope(() => listEffectiveness(filters));
