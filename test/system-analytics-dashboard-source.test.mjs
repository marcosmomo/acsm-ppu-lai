import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  evaluateBackendSystemAnalytics,
  resolveSystemAnalyticsSource,
} from '../lib/acsm/systemAnalyticsSource.mjs';

test('frontend is the default and invalid sources are rejected', () => {
  assert.equal(resolveSystemAnalyticsSource({}), 'frontend');
  assert.equal(resolveSystemAnalyticsSource({ ACSM_SYSTEM_ANALYTICS_SOURCE: 'BACKEND' }), 'backend');
  assert.throws(() => resolveSystemAnalyticsSource({ ACSM_SYSTEM_ANALYTICS_SOURCE: 'both' }), /frontend or backend/);
});

test('fresh backend analytics preserve the dashboard payload unchanged', () => {
  const analytics = { cpsCount: 2, globalOEE: { oee: 0.72 }, criticalCPS: { cpsId: 'cpslai2' } };
  const evaluated = evaluateBackendSystemAnalytics({
    calculatedAt: '2026-10-26T12:00:00.000Z', analytics,
  }, { now: Date.parse('2026-10-26T12:00:05.000Z'), maxAgeMs: 10_000 });
  assert.equal(evaluated.usable, true);
  assert.deepEqual(evaluated.analytics, analytics);
  assert.notEqual(evaluated.analytics, analytics);
});

test('unavailable, stale and population-empty results cannot reach dashboards', () => {
  const now = Date.parse('2026-10-26T12:01:00.000Z');
  assert.equal(evaluateBackendSystemAnalytics(null, { now }).reason, 'missing_analytics');
  assert.equal(evaluateBackendSystemAnalytics({ calculatedAt: 'bad', analytics: { cpsCount: 1 } }, { now }).reason, 'invalid_timestamp');
  assert.equal(evaluateBackendSystemAnalytics({ calculatedAt: '2026-10-26T12:00:00Z', analytics: { cpsCount: 1 } }, { now, maxAgeMs: 10_000 }).reason, 'stale_analytics');
  assert.equal(evaluateBackendSystemAnalytics({ calculatedAt: '2026-10-26T12:01:00Z', analytics: { cpsCount: 0 } }, { now }).reason, 'no_eligible_population');
});

test('CPSContext gates every event-driven calculation to frontend mode', () => {
  const source = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  const calls = [...source.matchAll(/runSystemAnalytics\(\)/g)];
  assert.equal(calls.length, 2);
  for (const call of calls) {
    const prefix = source.slice(Math.max(0, call.index - 120), call.index);
    assert.match(prefix, /systemAnalyticsSourceRef\.current === 'frontend'/);
  }
  assert.match(source, /if \(systemAnalyticsSource !== 'backend'\) return undefined;/);
  assert.match(source, /fetch\('\/api\/acsm\/system-analytics'/);
});
