import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFederatedAgent } from './agent.mjs';

const serviceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = createFederatedAgent({ logger: (event) => console.error(`[N1] ${event.stage}`) });
const evidence = await run({
  m2mKey: process.env.CPSLAI3_AGENT_M2M_API_KEY,
  sidecarSecret: process.env.CPSLAI3_AGENT_SIDECAR_SECRET,
  liveEnabled: process.env.CPSLAI3_AGENT_LIVE_ENABLED === 'true',
  needCognitive: process.env.CPSLAI3_AGENT_NEED_COGNITIVE === 'true',
  captureCognitive: process.env.CPSLAI3_AGENT_CAPTURE_COGNITIVE === 'true',
});
const evidenceDir = resolve(serviceRoot, 'evidence');
await mkdir(evidenceDir, { recursive: true });
const output = resolve(evidenceDir, `n1-${evidence.executionId}.json`);
await writeFile(output, `${JSON.stringify(evidence, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
console.log(JSON.stringify({ outcome: evidence.outcome, captureStatus: evidence.captureStatus, executionId: evidence.executionId, evidenceFile: output }));
if (evidence.outcome !== 'success' || evidence.captureStatus === 'failed') process.exitCode = 1;
