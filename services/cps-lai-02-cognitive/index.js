import { createCognitiveContract, createRuntime, ExperimentalCognitiveAnalysis, normalizeOeeEvidence } from '../cps-lai-cognitive-common/cognitiveService.js';
import { fileURLToPath } from 'node:url';
import { getCognitiveProfile } from '../../lib/cognitive/cognitiveProfiles.mjs';

export const COGNITIVE_PROFILE = getCognitiveProfile('cpslai2');
export const CONTRACT = createCognitiveContract({ cpsId: 'cpslai2', station: 'Joining Station', profile: COGNITIVE_PROFILE });
export class CognitiveAnalysis extends ExperimentalCognitiveAnalysis {
  constructor(options) { super(CONTRACT, options); }
  ingest(topic, payload) {
    if (topic !== 'cpslai2/oee') return super.ingest(topic, payload);
    const original = Buffer.isBuffer(payload) ? JSON.parse(payload.toString('utf8'))
      : typeof payload === 'string' ? JSON.parse(payload) : structuredClone(payload);
    const adapted = original?.evidenceOrigin === 'DEMONSTRATION_SYNTHETIC' && original?.physicalValidation === false
      ? { ...original, provenance: { ...original.provenance, classification: 'SYNTHETIC', evidenceOrigin: original.evidenceOrigin, physicalValidation: false } }
      : original;
    return super.ingest(topic, adapted);
  }
}
export const normalizeOeePayload = (payload) => normalizeOeeEvidence(CONTRACT, payload);
const runtime = createRuntime({ contract: CONTRACT, envPrefix: 'CPSLAI2' });
export const loadConfig = runtime.loadConfig;
export const startService = (config = loadConfig(), dependencies = {}) =>
  runtime.startService(config, { ...dependencies, analysis: dependencies.analysis || new CognitiveAnalysis(config) });

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startService().catch((error) => {
    console.error(`[COGNITIVE_START_ERROR] ${error.message}`);
    process.exitCode = 1;
  });
}
