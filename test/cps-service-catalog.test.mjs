import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCpsServiceCatalog,
  classifyEvidence,
  CPS_SERVICE_IDS,
} from '../lib/acsm/cpsServiceCatalog.mjs';
import {
  buildCpsLifecycleHistoryView,
  projectCpsLifecycleHistory,
} from '../lib/acsm/cpsServiceHistory.mjs';

const now = Date.now();
const cpsIds = ['cpslai1', 'cpslai2', 'cpslai3'];
const baseCps = (id) => ({
  id,
  aasMetadata: { id: `urn:test:${id}:aas` },
  aasDescription: `${id} registered asset description`,
  documents: { datasheetPdf: 'FIELD_CONFIRMATION_REQUIRED' },
});

test('all three CPS resolve the same seven service definitions', () => {
  for (const id of cpsIds) {
    const services = buildCpsServiceCatalog({ cps: baseCps(id), historyStatus: 'NO_DATA' });
    assert.deepEqual(services.map((service) => service.id), CPS_SERVICE_IDS);
    assert.equal(services.length, 7);
    assert.ok(services.every((service) => service.cpsId === id));
    assert.equal(services.find((service) => service.id === 'description').status, 'AVAILABLE');
    assert.equal(services.find((service) => service.id === 'datasheet').status, 'NO_DATA');
    assert.equal(services.find((service) => service.id === 'data-publication').status, 'AVAILABLE');
    assert.equal(services.some((service) => /discovery/i.test(service.name)), false);
  }
});

test('telemetry must be fresh, CPS-matched, and non-experimental', () => {
  const fresh = { cpsId: 'cpslai1', timestamp: new Date(now).toISOString(), source: 'OPC_UA', communication: { dataFresh: true }, data: { piece: true } };
  assert.equal(classifyEvidence(fresh, now), 'AVAILABLE');
  const mismatched = buildCpsServiceCatalog({ cps: baseCps('cpslai1'), telemetry: { ...fresh, cpsId: 'cpslai2' } });
  assert.equal(mismatched.find((service) => service.id === 'data').status, 'NO_DATA');
  const unlabelled = buildCpsServiceCatalog({ cps: baseCps('cpslai1'), telemetry: { ...fresh, cpsId: undefined } });
  assert.equal(unlabelled.find((service) => service.id === 'data').status, 'NO_DATA');
  const synthetic = { ...fresh, evidenceOrigin: 'DEMONSTRATION_SYNTHETIC' };
  assert.equal(classifyEvidence(synthetic, now), 'NO_DATA');
  assert.equal(classifyEvidence({ ...fresh, timestamp: new Date(now - 60_000).toISOString() }, now), 'UNAVAILABLE');
});

test('OEE and health only appear available with recent recorded evidence', () => {
  const id = 'cpslai2';
  const evidence = {
    cps: {
      ...baseCps(id),
      oee: { availability: 0.9, performance: 0.8, quality: 0.95, value: 0.684, lastUpdate: new Date(now).toISOString(), evidenceStatus: 'OPERATIONAL' },
      health: { score: 90, label: 'HEALTHY', lastUpdate: new Date(now).toISOString(), communication: { dataFresh: true } },
    },
  };
  const services = buildCpsServiceCatalog(evidence);
  assert.equal(services.find((service) => service.id === 'oee').status, 'AVAILABLE');
  assert.equal(services.find((service) => service.id === 'health').status, 'AVAILABLE');
  const stale = buildCpsServiceCatalog({ cps: { ...evidence.cps, oee: { ...evidence.cps.oee, lastUpdate: new Date(now - 60_000).toISOString() } } });
  assert.equal(stale.find((service) => service.id === 'oee').status, 'UNAVAILABLE');
});

test('history projection filters by exact CPS and omits internal details', () => {
  const projected = projectCpsLifecycleHistory([
    { id: 'a', cpsId: 'CPS-LAI-01', eventType: 'cps_registered', details: { brokerHost: 'private-host' }, message: 'Registered', ts: 1 },
    { id: 'b', cpsId: 'cpslai2', eventType: 'cps_registered', details: { secret: 'not-for-ui' }, message: 'Other CPS', ts: 2 },
    { id: 'c', cpsId: 'cpslai1', eventType: 'demo_scenario', details: { evidenceOrigin: 'DEMONSTRATION_SYNTHETIC' }, ts: 3 },
  ], 'cpslai01');
  assert.equal(projected.length, 1);
  assert.equal(projected[0].id, 'a');
  assert.equal(projected[0].cpsId, 'cpslai1');
  assert.equal(Object.hasOwn(projected[0], 'details'), false);
  assert.equal(JSON.stringify(projected).includes('private-host'), false);
});

test('history view keeps bounded recent records and collapses repeated AAS registrations', () => {
  const source = [
    { id: 'registered-1', cpsId: 'cpslai1', eventType: 'cps_registered', ts: 1 },
    { id: 'registered-2', cpsId: 'cpslai1', eventType: 'cps_registered', ts: 2 },
    ...Array.from({ length: 40 }, (_, index) => ({ id: `maintenance-${index}`, cpsId: 'cpslai1', eventType: 'MAINTENANCE_ENTERED', ts: index + 3 })),
  ];
  const result = buildCpsLifecycleHistoryView(source, 'cpslai1', 25);
  assert.equal(result.length, 25);
  assert.equal(result.filter((event) => event.eventType === 'cps_registered').length, 0);
  assert.equal(result[0].id, 'maintenance-15');
  assert.equal(result.at(-1).id, 'maintenance-39');

  const compact = buildCpsLifecycleHistoryView(source.slice(0, 3), 'cpslai1', 25);
  assert.deepEqual(compact.map((event) => event.id), ['registered-2', 'maintenance-0']);
});
