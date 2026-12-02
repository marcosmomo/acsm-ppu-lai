import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { summarize } from '../lib/statistics.mjs';
import { sanitize } from '../lib/evidence.mjs';

const input = process.argv[2];
const output = process.argv[3] || 'test/experimental/d443a/artifacts/metrics-summary.json';
if (!input) throw new Error('Usage: npm run metrics:d443a -- <metrics.json|jmeter.csv> [output.json]');
const raw = await readFile(input, 'utf8');
let rows;
if (input.toLowerCase().endsWith('.json')) rows = JSON.parse(raw);
else {
  const [header, ...lines] = raw.trim().split(/\r?\n/).map((line) => line.split(','));
  rows = lines.map((line) => Object.fromEntries(header.map((key, index) => [key, line[index]]))).map((row) => ({
    operation: row.label, component: row.threadName?.split(' ')[0] || 'JMeter', timestamp: new Date(Number(row.timeStamp)).toISOString(),
    elapsedMs: Number(row.elapsed), latencyMs: row.Latency === '' ? null : Number(row.Latency), httpStatus: Number(row.responseCode),
    success: row.success === 'true', scenarioId: row.scenarioId || 'D4.43A', executionId: row.executionId || null,
    federationId: row.federationId || null, assetId: row.assetId || null, resourceId: row.resourceId || null,
    contractRef: row.contractRef ? '[SANITIZED_AT_SOURCE]' : null,
  }));
}
const groups = rows.reduce((result, row) => {
  const key = `${row.component}::${row.operation}`;
  (result[key] ||= []).push(row);
  return result;
}, {});
const summary = { generatedAt: new Date().toISOString(), source: path.basename(input), overall: summarize(rows), groups: Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, summarize(value)])) };
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(sanitize(summary), null, 2));
console.log(`Wrote sanitized summary to ${output}`);
