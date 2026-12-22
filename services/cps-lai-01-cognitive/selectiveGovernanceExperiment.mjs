import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { evaluatePhysicalRecommendationGovernance } from '../../lib/governance/physicalRecommendationGovernance.mjs';

export const METHODOLOGY_VERSION = 'SELECTIVE_GOVERNANCE_HISTORICAL_REPLAY_V1';
export const EXPERIMENT_ID = 'selective-governance-historical-replay-v1';
export const EXECUTION_MODE = 'HISTORICAL_REPLAY_GOVERNANCE_EVALUATION';
export const EVIDENCE_FRESHNESS_LIMIT_MS = 5_000;
export const TARGET_RECOMMENDATION_IDS = Object.freeze([
  'prc1-db8a037a3d081a08',
  'prc1-e7aa5bf90b1f936c',
  'prc1-976571028241d51d',
  'prc1-58a085411359fe07',
]);

const POLICY_SCENARIOS = Object.freeze([
  { id: 'POLICY_ABSENT', value: undefined },
  { id: 'POLICY_ALLOW', value: 'ALLOW' },
  { id: 'POLICY_DENY', value: 'DENY' },
]);

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const quoteCsv = (value) => {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function assessExperimentalFreshness(event, limitMs = EVIDENCE_FRESHNESS_LIMIT_MS) {
  const experimentalMs = Date.parse(event.experimentalTime);
  const sourceMs = Date.parse(event.sourceTimestamp);
  const receivedMs = Date.parse(event.receivedAt);
  const ages = {
    sourceAgeMs: experimentalMs - sourceMs,
    receivedAgeMs: experimentalMs - receivedMs,
  };
  const current = [experimentalMs, sourceMs, receivedMs].every(Number.isFinite)
    && ages.sourceAgeMs >= 0 && ages.receivedAgeMs >= 0
    && ages.sourceAgeMs <= limitMs && ages.receivedAgeMs <= limitMs;
  return { status: current ? 'CURRENT' : 'NOT_CURRENT', limitMs, ...ages, referenceTime: event.experimentalTime };
}

export function buildExperimentalProfile(sourceProfile, scenario) {
  const profile = structuredClone(sourceProfile);
  profile.profileId = `${sourceProfile.profileId}-EXP-${scenario.id}`;
  profile.profileVersion = `${sourceProfile.profileVersion}-experimental-${scenario.id.toLowerCase()}`;
  profile.experimentalConfiguration = true;
  profile.sourceProfileId = sourceProfile.profileId;
  profile.sourceProfileVersion = sourceProfile.profileVersion;
  profile.configurationPurpose = 'CONTROLLED_EXPERIMENT_NOT_HISTORICAL_STATE_RECONSTRUCTION';
  profile.policies = structuredClone(sourceProfile.policies || {});
  if (scenario.value === undefined) delete profile.policies.recommendation;
  else profile.policies.recommendation = scenario.value;
  return profile;
}

export function evaluateScenario({ event, sourceProfile, scenario }) {
  const recommendation = structuredClone(event.result);
  const freshness = assessExperimentalFreshness(event);
  if (freshness.status !== 'CURRENT') recommendation.communicationState = 'UNKNOWN';
  const profile = buildExperimentalProfile(sourceProfile, scenario);
  const ppuCycleState = 'ACTIVE';
  const governance = evaluatePhysicalRecommendationGovernance({ recommendation, profile, ppuCycleState });
  return {
    experimentId: EXPERIMENT_ID,
    executionMode: EXECUTION_MODE,
    evidenceOrigin: event.evidenceOrigin,
    recommendationId: recommendation.recommendationId,
    recommendationContractVersion: recommendation.contractVersion,
    recommendationState: recommendation.recommendationState,
    recommendationAction: recommendation.action,
    learningModelVersion: recommendation.modelVersion,
    sourceExperimentId: event.experimentId,
    sourceTimestamp: event.sourceTimestamp,
    originalRecommendationTimestamp: recommendation.timestamp,
    experimentalTime: event.experimentalTime,
    evidenceFreshness: freshness,
    experimentalProfileId: profile.profileId,
    experimentalProfileVersion: profile.profileVersion,
    sourceProfileId: sourceProfile.profileId,
    sourceProfileVersion: sourceProfile.profileVersion,
    policyCondition: scenario.id,
    policyApplied: scenario.value ?? 'ABSENT',
    ppuContext: {
      cycleState: ppuCycleState,
      nature: 'EXPERIMENTAL_CONFIGURATION_NOT_HISTORICAL_STATE_RECONSTRUCTION',
    },
    governanceStatus: governance.governanceStatus,
    governanceDecision: governance.governanceDecision,
    decisionRationale: governance.decisionRationale,
    humanReviewRequirement: governance.humanReviewRequirement,
    actionAuthorization: governance.actionAuthorization,
    executionStatus: governance.executionStatus,
    applicablePolicy: governance.applicablePolicy,
    physicalExecutionAttempted: false,
  };
}

async function selectRecommendations(resultsPath) {
  const selected = new Map();
  const input = createReadStream(resultsPath, { encoding: 'utf8' });
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.includes('"kind":"recommendation"')) continue;
    const event = JSON.parse(line);
    const id = event?.result?.recommendationId;
    if (!TARGET_RECOMMENDATION_IDS.includes(id)) continue;
    if (selected.has(id)) throw new Error(`Duplicate recommendation selected: ${id}`);
    selected.set(id, event);
  }
  const missing = TARGET_RECOMMENDATION_IDS.filter((id) => !selected.has(id));
  if (missing.length) throw new Error(`Recommendations not found: ${missing.join(', ')}`);
  return TARGET_RECOMMENDATION_IDS.map((id) => selected.get(id));
}

export async function runSelectiveGovernanceExperiment({ repositoryRoot, outputDirectory } = {}) {
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const root = repositoryRoot || path.resolve(scriptDirectory, '../..');
  const replayDirectory = path.join(scriptDirectory, 'experiments', 'historical-replay-v1-20261217-18-full');
  const resultsPath = path.join(replayDirectory, 'results.jsonl');
  const governanceStorePath = path.join(root, 'data', 'governance-store.json');
  const output = outputDirectory || path.join(scriptDirectory, 'experiments', EXPERIMENT_ID);
  const [resultsBytes, storeBytes] = await Promise.all([readFile(resultsPath), readFile(governanceStorePath)]);
  const store = JSON.parse(storeBytes.toString('utf8'));
  const sourceProfile = store?.profiles?.cpslai1;
  if (!sourceProfile) throw new Error('CPS-LAI-01 governance profile was not found.');
  const recommendations = await selectRecommendations(resultsPath);
  const rows = recommendations.flatMap((event) => POLICY_SCENARIOS.map((scenario) => evaluateScenario({ event, sourceProfile, scenario })));
  const uniqueKeys = new Set(rows.map((row) => `${row.recommendationId}|${row.policyCondition}`));
  if (uniqueKeys.size !== rows.length) throw new Error('Duplicate experimental evaluations detected.');
  const profileSnapshots = POLICY_SCENARIOS.map((scenario) => buildExperimentalProfile(sourceProfile, scenario));
  const report = {
    methodologyVersion: METHODOLOGY_VERSION,
    experimentId: EXPERIMENT_ID,
    executionMode: EXECUTION_MODE,
    evaluationNature: 'READ_ONLY_CONTROLLED_POST_PROCESSING',
    sourceArtifacts: {
      resultsPath: path.relative(root, resultsPath).replaceAll('\\', '/'),
      resultsSha256: sha256(resultsBytes),
      sourceExperimentId: 'historical-replay-v1-20261217-18-full',
    },
    sourceProfile: {
      profileId: sourceProfile.profileId,
      profileVersion: sourceProfile.profileVersion,
      status: sourceProfile.status,
      snapshotSha256: sha256(JSON.stringify(sourceProfile)),
    },
    experimentalConfiguration: {
      ppuCycleState: 'ACTIVE',
      qualification: 'NOT_A_PROVEN_HISTORICAL_CPS_STATE',
      freshnessLimitMs: EVIDENCE_FRESHNESS_LIMIT_MS,
      policyConditions: POLICY_SCENARIOS.map(({ id, value }) => ({ id, recommendation: value ?? 'ABSENT' })),
    },
    contracts: recommendations.map((event) => ({
      recommendationId: event.result.recommendationId,
      contractVersion: event.result.contractVersion,
      recommendationState: event.result.recommendationState,
      action: event.result.action,
    })),
    summary: {
      recommendationCount: recommendations.length,
      evaluationCount: rows.length,
      uniqueEvaluationCount: uniqueKeys.size,
      governanceStatuses: Object.fromEntries([...new Set(rows.map((row) => row.governanceStatus))].sort().map((status) => [status, rows.filter((row) => row.governanceStatus === status).length])),
      allEvidenceCurrentAtExperimentalTime: rows.every((row) => row.evidenceFreshness.status === 'CURRENT'),
      allActionsNotAuthorized: rows.every((row) => row.actionAuthorization === 'NOT_AUTHORIZED'),
      allExecutionsNotExecuted: rows.every((row) => row.executionStatus === 'NOT_EXECUTED' && row.physicalExecutionAttempted === false),
    },
    evaluations: rows,
  };
  const columns = [
    'experimentId', 'executionMode', 'evidenceOrigin', 'recommendationId', 'recommendationContractVersion',
    'recommendationState', 'recommendationAction', 'learningModelVersion', 'sourceProfileId', 'sourceProfileVersion',
    'experimentalProfileId', 'experimentalProfileVersion', 'policyCondition', 'policyApplied', 'sourceTimestamp',
    'originalRecommendationTimestamp', 'experimentalTime', 'evidenceFreshness', 'ppuContext', 'governanceStatus',
    'governanceDecision', 'decisionRationale', 'humanReviewRequirement', 'actionAuthorization', 'executionStatus',
    'physicalExecutionAttempted',
  ];
  const csv = [columns.join(','), ...rows.map((row) => columns.map((column) => quoteCsv(row[column])).join(','))].join('\n') + '\n';
  await mkdir(output, { recursive: true });
  await Promise.all([
    writeFile(path.join(output, 'governance-comparative-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8'),
    writeFile(path.join(output, 'governance-comparative-results.csv'), csv, 'utf8'),
    writeFile(path.join(output, 'experimental-profile-snapshots.json'), `${JSON.stringify({ methodologyVersion: METHODOLOGY_VERSION, sourceProfile, experimentalProfiles: profileSnapshots }, null, 2)}\n`, 'utf8'),
  ]);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await runSelectiveGovernanceExperiment();
  process.stdout.write(`${JSON.stringify(report.summary, null, 2)}\n`);
}
