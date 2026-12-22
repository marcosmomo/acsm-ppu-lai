import { createCognitiveContract, createRuntime, ExperimentalCognitiveAnalysis, normalizeOeeEvidence } from '../cps-lai-cognitive-common/cognitiveService.js';
import { fileURLToPath } from 'node:url';
import { getCognitiveProfile } from '../../lib/cognitive/cognitiveProfiles.mjs';

export const COGNITIVE_PROFILE = getCognitiveProfile('cpslai3');
export const CONTRACT = createCognitiveContract({ cpsId: 'cpslai3', station: 'Sorting Station', profile: COGNITIVE_PROFILE });
const normalizeAnalyticalOrigin = (input) => {
  const payload = Buffer.isBuffer(input) ? JSON.parse(input.toString('utf8'))
    : typeof input === 'string' ? JSON.parse(input) : structuredClone(input);
  const evidenceOrigin = payload?.provenance?.evidenceOrigin ?? payload?.evidenceOrigin;
  if (String(evidenceOrigin || '').toUpperCase() !== 'DEMONSTRATION_SYNTHETIC') return payload;
  return {
    ...payload,
    provenance: {
      ...(payload.provenance || {}),
      classification: 'SYNTHETIC',
      evidenceOrigin: 'DEMONSTRATION_SYNTHETIC',
      physicalValidation: payload?.provenance?.physicalValidation ?? payload?.physicalValidation ?? false,
    },
  };
};
export class CognitiveAnalysis extends ExperimentalCognitiveAnalysis {
  constructor(options) { super(CONTRACT, options); }
  ingest(topic, input) {
    return super.ingest(topic, topic === 'cpslai3/oee' ? normalizeAnalyticalOrigin(input) : input);
  }
}
export const normalizeOeePayload = (payload) => normalizeOeeEvidence(CONTRACT, normalizeAnalyticalOrigin(payload));
const runtime = createRuntime({ contract: CONTRACT, envPrefix: 'CPSLAI3' });
export const loadConfig = runtime.loadConfig;
export const startService = (config = loadConfig(), dependencies = {}) => runtime.startService(config, {
  ...dependencies,
  analysis: dependencies.analysis || new CognitiveAnalysis(config),
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startService(undefined, { logger: console }).catch((error) => {
    console.error(`[COGNITIVE_START_ERROR] ${error.message}`);
    process.exitCode = 1;
  });
}
