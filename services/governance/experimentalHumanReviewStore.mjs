import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { withGovernanceFileLock } from '../../lib/governance/governanceFileLock.mjs';

export const HUMAN_REVIEW_DECISIONS = Object.freeze([
  'ACCEPT_INFORMATIONAL_GUIDANCE',
  'REJECT_INFORMATIONAL_GUIDANCE',
  'REQUEST_ADDITIONAL_EVIDENCE',
]);

const DEFAULT_STORE = Object.freeze({
  schemaVersion: 'ACSM_EXPERIMENTAL_HUMAN_REVIEW_V1',
  experimentId: 'human-in-the-loop-v1',
  reviews: [],
});
const clean = (value) => String(value ?? '').trim();
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const error = (message, status = 400, code = 'INVALID_HUMAN_REVIEW') => Object.assign(new Error(message), { status, details: { code } });

export const defaultExperimentalHumanReviewStorePath = () => path.resolve(
  process.env.ACSM_EXPERIMENTAL_HUMAN_REVIEW_STORE_PATH
    || path.join(process.cwd(), 'services', 'cps-lai-01-cognitive', 'experiments', 'human-in-the-loop-v1', 'human-reviews.json')
);

const readStore = (storePath) => {
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    if (parsed?.schemaVersion !== DEFAULT_STORE.schemaVersion || !Array.isArray(parsed.reviews)) throw new Error('schema');
    return parsed;
  } catch (readError) {
    if (readError.code === 'ENOENT') return structuredClone(DEFAULT_STORE);
    throw error('Experimental Human Review storage is invalid.', 500, 'EXPERIMENTAL_HUMAN_REVIEW_STORE_INVALID');
  }
};

const durableWrite = (storePath, store) => {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const temporary = `${storePath}.${process.pid}.${randomUUID()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  fs.renameSync(temporary, storePath);
};

export function buildHumanReviewRecord({ scenario, input, now = () => new Date().toISOString() }) {
  const reviewerId = clean(input?.reviewerId);
  const humanDecision = clean(input?.humanDecision).toUpperCase();
  const rationale = clean(input?.rationale);
  const additionalKnowledge = clean(input?.additionalKnowledge);
  if (!scenario?.recommendation?.recommendationId) throw error('A server-qualified experimental recommendation is required.');
  if (clean(input?.recommendationId) !== scenario.recommendation.recommendationId) throw error('Recommendation identity does not match the selected experimental scenario.', 409, 'HUMAN_REVIEW_RECOMMENDATION_MISMATCH');
  if (!reviewerId) throw error('Reviewer is required.');
  if (!HUMAN_REVIEW_DECISIONS.includes(humanDecision)) throw error('Select a supported Human Decision.');
  if (!rationale) throw error('Rationale is required.');
  const reviewedAt = new Date(now()).toISOString();
  const stableContent = {
    experimentId: 'human-in-the-loop-v1',
    scenarioId: scenario.scenarioId,
    executionMode: scenario.executionMode,
    cpsId: scenario.recommendation.cpsId,
    recommendationId: scenario.recommendation.recommendationId,
    reviewerId,
    humanDecision,
    rationale,
    additionalKnowledge,
  };
  return {
    humanReviewId: `hrv1-${digest(stableContent).slice(0, 20)}`,
    schemaVersion: 'ACSM_HUMAN_REVIEW_CONTRIBUTION_V1',
    contributionType: 'human',
    reviewStatus: 'COMPLETED',
    ...stableContent,
    learningModelVersion: scenario.recommendation.modelVersion,
    evidence: structuredClone(scenario.recommendation.evidence),
    cognitiveReferences: {
      reasoningId: scenario.recommendation.reasoningId || null,
      predictionId: scenario.recommendation.predictionId || null,
    },
    governanceProfile: {
      profileId: scenario.governanceProfile.profileId,
      profileVersion: scenario.governanceProfile.profileVersion,
    },
    governanceDecision: scenario.governance.governanceDecision,
    governanceStatus: scenario.governance.governanceStatus,
    humanReviewRequirement: scenario.governance.humanReviewRequirement,
    evidenceTimestamp: scenario.sourceTimestamp || scenario.recommendation.timestamp,
    reviewedAt,
    actionAuthorization: 'NOT_AUTHORIZED',
    executionStatus: 'NOT_EXECUTED',
    physicalExecutionAttempted: false,
    hcmCompatibility: {
      futureEpisodeContribution: true,
      contributionType: 'human',
      observedBy: reviewerId,
      observation: rationale,
      automaticHcmPersistence: false,
    },
  };
}

export function createExperimentalHumanReviewRepository({ storePath = defaultExperimentalHumanReviewStorePath(), now } = {}) {
  const resolvedPath = path.resolve(storePath);
  return {
    storePath: resolvedPath,
    list({ scenarioId, recommendationId, executionMode } = {}) {
      return readStore(resolvedPath).reviews.filter((review) =>
        (!scenarioId || review.scenarioId === scenarioId)
        && (!recommendationId || review.recommendationId === recommendationId)
        && (!executionMode || review.executionMode === executionMode)
      );
    },
    async register({ scenario, input }) {
      const record = buildHumanReviewRecord({ scenario, input, now });
      return withGovernanceFileLock(resolvedPath, async () => {
        const store = readStore(resolvedPath);
        const existing = store.reviews.find((review) => review.humanReviewId === record.humanReviewId);
        if (existing) return { review: existing, created: false, idempotent: true };
        store.reviews.push(record);
        durableWrite(resolvedPath, store);
        return { review: record, created: true, idempotent: false };
      });
    },
  };
}
