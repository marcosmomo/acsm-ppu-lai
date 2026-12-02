import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitize, sanitizeRef, metric } from '../lib/evidence.mjs';
import { summarize } from '../lib/statistics.mjs';

test('sanitizer removes credentials recursively and from strings', () => {
  const clean = sanitize({ token: 'real', contractRef: 'contract-1', nested: { authorization: 'Bearer abc.def', note: 'Bearer xyz' } });
  assert.equal(clean.token, '[REDACTED]');
  assert.match(clean.contractRef, /^sha256:[a-f0-9]{16}$/);
  assert.deepEqual(clean.nested, { authorization: '[REDACTED]', note: 'Bearer [REDACTED]' });
  assert.match(sanitizeRef('contract-1'), /^sha256:[a-f0-9]{16}$/);
  assert.equal(JSON.stringify(clean).includes('abc.def'), false);
});

test('metric never persists a raw contract reference', () => {
  const row = metric({ operation: 'consume', component: 'sidecar', startedAtMs: Date.now(), response: { status: 200, ok: true }, context: { scenarioId: 'D4.43A', executionId: 'x' }, fields: { contractRef: 'raw-secret-ref' } });
  assert.notEqual(row.contractRef, 'raw-secret-ref');
  assert.equal(row.latencyMs, null);
});

test('statistics calculate observed values and mark small samples exploratory', () => {
  const rows = [10, 20, 30].map((elapsedMs, index) => ({ elapsedMs, success: index !== 2, timestamp: `2026-01-01T00:00:0${index}.000Z` }));
  const result = summarize(rows);
  assert.equal(result.meanMs, 20);
  assert.equal(result.medianMs, 20);
  assert.equal(result.errorRate, 1 / 3);
  assert.match(result.note, /Exploratory/);
});
