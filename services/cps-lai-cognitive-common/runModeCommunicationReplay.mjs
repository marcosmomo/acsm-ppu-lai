import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildComparison, runModeCommunicationReplay } from './modeCommunicationHistoricalReplay.mjs';

const parseArgs = (values) => Object.fromEntries(values.flatMap((value, index) => {
  if (!value.startsWith('--')) return [];
  const equal = value.indexOf('=');
  if (equal > 2) return [[value.slice(2, equal), value.slice(equal + 1)]];
  return [[value.slice(2), values[index + 1]?.startsWith('--') ? true : values[index + 1]]];
}));
const args = parseArgs(process.argv.slice(2));

export async function runBoth({ root = 'services/cps-lai-cognitive-common/experiments', suffix = '', maxRecords = null } = {}) {
  await mkdir(resolve(root), { recursive: true });
  const reports = [];
  for (const cpsId of ['cpslai2', 'cpslai3']) {
    const experimentId = `mode-communication-historical-replay-v1-${cpsId}${suffix}`;
    const result = await runModeCommunicationReplay({ cpsId, experimentId, outputDir: resolve(root, experimentId), maxRecords });
    reports.push(result.report);
  }
  const comparison = buildComparison(...reports);
  const comparisonPath = resolve(root, `mode-communication-historical-replay-v1-comparison${suffix}.json`);
  await writeFile(comparisonPath, `${JSON.stringify(comparison, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  return { reports, comparison, comparisonPath };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runBoth({ root: args.root, suffix: args.suffix || '', maxRecords: args.maxRecords ? Number(args.maxRecords) : null });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
