import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { evaluatePhysicalRecommendationGovernance } from '../../lib/governance/physicalRecommendationGovernance.mjs';
import { PhysicalRecommendationEngine } from '../cps-lai-01-cognitive/physicalRecommendation.js';

const HISTORICAL_RECOMMENDATION_ID = 'prc1-e7aa5bf90b1f936c';
const ROOT = process.cwd();
const HISTORICAL_RESULTS = path.join(ROOT, 'services', 'cps-lai-01-cognitive', 'experiments', 'historical-replay-v1-20261217-18-full', 'results.jsonl');
const GOVERNANCE_REPORT = path.join(ROOT, 'services', 'cps-lai-01-cognitive', 'experiments', 'selective-governance-historical-replay-v1', 'governance-comparative-report.json');
const PROFILE_SNAPSHOTS = path.join(ROOT, 'services', 'cps-lai-01-cognitive', 'experiments', 'selective-governance-historical-replay-v1', 'experimental-profile-snapshots.json');

let scenariosPromise;
const findHistoricalEvent = async () => {
  const input = createReadStream(HISTORICAL_RESULTS, { encoding: 'utf8' });
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.includes(HISTORICAL_RECOMMENDATION_ID)) continue;
    const event = JSON.parse(line);
    if (event?.result?.recommendationId === HISTORICAL_RECOMMENDATION_ID) return event;
  }
  throw new Error(`Historical recommendation ${HISTORICAL_RECOMMENDATION_ID} was not found.`);
};

const syntheticRecommendation = () => {
  const times = ['2026-12-18T18:00:00.000Z', '2026-12-18T18:00:10.000Z', '2026-12-18T18:00:20.000Z'];
  let currentTime = times[0];
  const engine = new PhysicalRecommendationEngine({ now: () => currentTime });
  const model = { modelVersion: 'synthetic-fixture-learning-v1', modelStatus: 'READY' };
  const evaluations = times.map((timestamp, index) => {
    currentTime = timestamp;
    const reasoningId = `synthetic-qualified-deviation-${index + 1}`;
    const reasoning = {
      reasoningId,
      reasoningState: 'DEVIATION_DETECTED',
      timestamp,
      modelVersion: model.modelVersion,
      modelStatus: model.modelStatus,
      activityState: 'ACTIVE',
      communicationState: 'CURRENT',
      evidenceCount: 1,
      evidence: { references: [{ id: `synthetic-fixture-evidence-${index + 1}`, timestamp }] },
      deviations: [{ indicator: 'cycleDurationMs', interpretation: 'SYNTHETIC_TEST fixture only' }],
    };
    return engine.evaluate({ model, reasoning, prediction: null });
  });
  const recommendation = evaluations.at(-1);
  if (recommendation?.recommendationState !== 'HUMAN_REVIEW_REQUIRED' || recommendation?.requiresHumanReview !== true) {
    throw new Error('The existing Physical Recommendation rule did not request review after three fixture deviations.');
  }
  return { recommendation, evaluations };
};

const buildScenarios = async () => {
  const [historicalEvent, report, snapshots] = await Promise.all([
    findHistoricalEvent(),
    readFile(GOVERNANCE_REPORT, 'utf8').then(JSON.parse),
    readFile(PROFILE_SNAPSHOTS, 'utf8').then(JSON.parse),
  ]);
  const allowProfile = snapshots.experimentalProfiles.find((profile) => profile?.policies?.recommendation === 'ALLOW');
  const historicalGovernance = report.evaluations.find((row) => row.recommendationId === HISTORICAL_RECOMMENDATION_ID && row.policyApplied === 'ALLOW');
  if (!allowProfile || !historicalGovernance) throw new Error('The isolated ALLOW governance snapshot is unavailable.');
  const historical = {
    scenarioId: 'historical-replay-prc1-e7aa5bf90b1f936c',
    label: 'Historical Replay: qualified deviation',
    executionMode: 'HISTORICAL_REPLAY',
    evidenceOrigin: historicalEvent.evidenceOrigin,
    sourceExperimentId: historicalEvent.experimentId,
    sourceTimestamp: historicalEvent.sourceTimestamp,
    experimentalTime: historicalEvent.experimentalTime,
    recommendation: historicalEvent.result,
    governanceProfile: allowProfile,
    ppuCycleState: 'ACTIVE',
    governance: {
      governanceStatus: historicalGovernance.governanceStatus,
      governanceDecision: historicalGovernance.governanceDecision,
      decisionRationale: historicalGovernance.decisionRationale,
      humanReviewRequirement: historicalGovernance.humanReviewRequirement,
      actionAuthorization: historicalGovernance.actionAuthorization,
      executionStatus: historicalGovernance.executionStatus,
    },
    fixture: false,
  };
  const synthetic = syntheticRecommendation();
  const syntheticGovernance = evaluatePhysicalRecommendationGovernance({ recommendation: synthetic.recommendation, profile: allowProfile, ppuCycleState: 'ACTIVE' });
  return [historical, {
    scenarioId: 'synthetic-three-qualified-consecutive-deviations',
    label: 'Synthetic Test: three consecutive deviations',
    executionMode: 'SYNTHETIC_TEST',
    evidenceOrigin: 'SYNTHETIC_FIXTURE',
    sourceExperimentId: 'human-in-the-loop-v1',
    sourceTimestamp: synthetic.recommendation.timestamp,
    experimentalTime: synthetic.recommendation.timestamp,
    recommendation: synthetic.recommendation,
    governanceProfile: allowProfile,
    ppuCycleState: 'ACTIVE',
    governance: syntheticGovernance,
    fixture: true,
    fixtureIdentity: 'SYNTHETIC_TEST_THREE_QUALIFIED_CONSECUTIVE_DEVIATIONS_V1',
    qualifyingEvaluations: synthetic.evaluations.map((item) => ({ recommendationId: item.recommendationId, reasoningId: item.reasoningId, recommendationState: item.recommendationState, requiresHumanReview: item.requiresHumanReview })),
  }];
};

export const getCpsLai1HumanReviewScenarios = async () => {
  scenariosPromise ||= buildScenarios();
  return structuredClone(await scenariosPromise);
};

export const getCpsLai1HumanReviewScenario = async (scenarioId) => {
  const scenario = (await getCpsLai1HumanReviewScenarios()).find((item) => item.scenarioId === scenarioId);
  if (!scenario) throw Object.assign(new Error('Human Review experimental scenario was not found.'), { status: 404 });
  return scenario;
};
