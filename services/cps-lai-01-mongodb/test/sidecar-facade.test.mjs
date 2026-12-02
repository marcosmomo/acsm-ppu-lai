import test from 'node:test';
import assert from 'node:assert/strict';

import { createQueryHandler } from '../../cps-lai-mongodb-common/query-api.js';
import {
  CPSLAI1_SIDECAR_COLLECTIONS,
  createCpsLai1SidecarRoutes,
  loadOfficialCpsLai1Aas,
  loadSnapshotPolicy,
} from '../src/sidecar-facade.js';

const FIXED_NOW = new Date('2026-10-29T12:00:00.000Z');
const AUTH = { mode: 'bearer', token: 'correct-token' };

const compare = (left, right) => left instanceof Date || right instanceof Date
  ? new Date(left).getTime() - new Date(right).getTime()
  : String(left).localeCompare(String(right));

function matches(document, filter) {
  if (filter.$and) return filter.$and.every((item) => matches(document, item));
  if (filter.$or) return filter.$or.some((item) => matches(document, item));
  return Object.entries(filter).every(([field, expected]) => {
    const actual = document[field];
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      return Object.entries(expected).every(([operator, value]) => {
        const result = compare(actual, value);
        return operator === '$gte' ? result >= 0 : operator === '$lte' ? result <= 0 : operator === '$lt' ? result < 0 : operator === '$gt' ? result > 0 : false;
      });
    }
    return compare(actual, expected) === 0;
  });
}

function temporaryDb(seed, { fail = false } = {}) {
  return { collection(name) { return { find(filter) {
    if (fail) throw new Error('temporary store unavailable');
    let rows = structuredClone(seed[name] || []).filter((row) => matches(row, filter));
    return {
      sort(spec) {
        const fields = Object.entries(spec);
        rows.sort((a, b) => {
          for (const [field, direction] of fields) {
            const result = compare(a[field], b[field]);
            if (result) return result * direction;
          }
          return 0;
        });
        return this;
      },
      limit(count) { rows = rows.slice(0, count); return this; },
      async toArray() { return rows; },
    };
  } }; } };
}

function fixtureSeed() {
  const at = new Date('2026-10-29T11:59:30.000Z');
  return {
    operational_records: [{
      cpsId: 'cpslai1', recordId: 'op-1', recordType: 'status', topic: 'cpslai1/status', sourceTimestamp: at,
      payload: { operationalState: 'RUNNING', temperature: 22, password: 'hidden', evidenceOrigin: 'OPC_UA_PHYSICAL', physicalValidation: true },
      projection: { operationalState: 'RUNNING' },
    }],
    cognitive_knowledge: [{
      cpsId: 'cpslai1', knowledgeId: 'ck-1', generatedAt: at, modelVersion: '1', originalPayload: { private: true },
    }],
    ppu_events: [{
      cpsId: 'cpslai1', eventId: 'ppu-1', operation: 'PLAY', result: 'COMPLETED', occurredAt: at,
      payload: { private: true }, actor: { name: 'private' },
    }],
    hcm_episodes: [{
      cpsId: 'cpslai1', episodeId: 'ep-1', status: 'closed', trigger: 'test', updatedAt: at,
      originalSnapshot: { private: true }, decisions: [{ private: true }],
    }],
    hcm_knowledge: [{
      cpsId: 'cpslai1', knowledgeId: 'hk-1', source: 'episode', episodeId: 'ep-1', createdAt: at,
      originalKnowledge: { private: true }, humanCuration: { private: true },
    }],
  };
}

function handler(db = temporaryDb(fixtureSeed()), routeOptions = {}) {
  return createQueryHandler({
    db,
    cpsId: 'cpslai1',
    auth: AUTH,
    openapi: {},
    additionalRoutes: createCpsLai1SidecarRoutes({ now: () => new Date(FIXED_NOW), ...routeOptions }),
  });
}

async function invoke({ url, method = 'GET', token = AUTH.token, db, routeOptions } = {}) {
  const result = { status: null, headers: {}, body: null };
  const response = {
    writeHead(status, headers) { result.status = status; result.headers = headers; },
    end(body) { result.body = JSON.parse(body); },
  };
  await handler(db, routeOptions)({ method, url, headers: token === null ? {} : { authorization: `Bearer ${token}` } }, response);
  return result;
}

test('serves the complete authorized AAS Environment only after checking its frozen hash', async () => {
  const official = loadOfficialCpsLai1Aas();
  assert.equal(official.hash, 'b5ca586f90662dbebf5d829d92c2e53d342301b1378fb4ed0223641091ade692');
  const response = await invoke({ url: '/api/aas' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, official.document);
  assert.equal(response.headers['X-Asset-Id'], official.reference.assetId);
  assert.equal(response.headers['X-Eclass-Irdi'], undefined);
  assert.equal(response.headers['X-AAS-Source-SHA256'], official.hash);
});

test('selects all three contracted submodels and aliases Nameplate to DigitalNameplate', async () => {
  for (const [requested, expected] of [['Nameplate', 'DigitalNameplate'], ['TechnicalData', 'TechnicalData'], ['OperationalData', 'OperationalData']]) {
    const response = await invoke({ url: `/api/aas?submodel=${requested}` });
    assert.equal(response.status, 200);
    assert.equal(response.body.assetAdministrationShells.length, 1);
    assert.deepEqual(response.body.submodels.map(({ idShort }) => idShort), [expected]);
    assert.equal(response.body.assetAdministrationShells[0].submodels.length, 1);
  }
});

test('rejects unknown or repeated submodel selection explicitly', async () => {
  assert.deepEqual((await invoke({ url: '/api/aas?submodel=Governance' })).body.error.code, 'INVALID_SUBMODEL');
  assert.deepEqual((await invoke({ url: '/api/aas?submodel=Nameplate&submodel=TechnicalData' })).body.error.code, 'INVALID_PARAMETER');
});

test('returns a recent explicitly validated physical operational snapshot without exposing its raw payload', async () => {
  const response = await invoke({ url: '/api/data' });
  assert.equal(response.status, 200);
  assert.equal(response.body.equipmentId, 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor');
  assert.equal(response.body.equipmentType, 'cpslai1');
  assert.equal(response.body.eclassIrdi, null);
  assert.equal(response.body.eclassClass, null);
  assert.equal(response.body.timestamp, '2026-10-29T11:59:30.000Z');
  assert.equal(response.body.state, 'running');
  assert.equal(response.body.metrics.recordId, 'op-1');
  assert.equal(response.body.metrics.ageSeconds, 30);
  assert.equal(response.body.metrics.evidence.physicalValidation, true);
  assert.equal(response.body.metrics.record, undefined);
  assert.equal(JSON.stringify(response.body.metrics).includes('temperature'), false);
  assert.equal(JSON.stringify(response.body.metrics).includes('password'), false);
});

test('reports unavailable when no operational snapshot exists', async () => {
  const response = await invoke({ url: '/api/data', db: temporaryDb({}) });
  assert.equal(response.status, 200);
  assert.equal(response.body.state, 'unavailable');
  assert.equal(response.body.metrics.availability, 'NO_PERSISTED_OPERATIONAL_DATA');
  assert.equal(response.body.timestamp, null);
});

function operationalFixture({
  sourceTimestamp,
  state = 'RUNNING',
  evidenceOrigin = 'OPC_UA_PHYSICAL',
  physicalValidation = true,
  source = 'OPC_UA',
  producerComponent = 'CPS_LAI_01_PHYSICAL_ADAPTER',
} = {}) {
  return temporaryDb({ operational_records: [{
    cpsId: 'cpslai1',
    recordId: 'candidate',
    recordType: 'telemetry',
    topic: 'cpslai1/data',
    sourceTimestamp,
    projection: { operationalState: state },
    payload: { operationalState: state, evidenceOrigin, physicalValidation, source, producerComponent },
  }] });
}

test('rejects stale operational evidence even when its source is OPC_UA', async () => {
  const response = await invoke({
    url: '/api/data',
    db: operationalFixture({ sourceTimestamp: new Date('2026-10-29T11:50:00Z'), source: 'OPC_UA' }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.state, 'unavailable');
  assert.equal(response.body.timestamp, null);
  assert.equal(response.body.metrics.availability, 'STALE_OPERATIONAL_DATA');
  assert.equal(response.body.metrics.latestSourceTimestamp, '2026-10-29T11:50:00.000Z');
});

test('rejects recent synthetic evidence', async () => {
  const response = await invoke({
    url: '/api/data',
    db: operationalFixture({ sourceTimestamp: new Date('2026-10-29T11:59:45Z'), evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', physicalValidation: true }),
  });
  assert.equal(response.body.state, 'unavailable');
  assert.equal(response.body.timestamp, null);
  assert.equal(response.body.metrics.availability, 'SYNTHETIC_EVIDENCE');
  assert.equal(response.body.metrics.latestSourceTimestamp, '2026-10-29T11:59:45.000Z');
});

test('rejects DEMONSTRATION_SYNTHETIC even when source says OPC_UA', async () => {
  const response = await invoke({
    url: '/api/data',
    db: operationalFixture({ sourceTimestamp: new Date('2026-10-29T11:59:45Z'), evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', source: 'OPC_UA' }),
  });
  assert.equal(response.body.state, 'unavailable');
  assert.equal(response.body.timestamp, null);
  assert.equal(response.body.metrics.availability, 'SYNTHETIC_EVIDENCE');
  assert.equal(response.body.metrics.latestSourceTimestamp, '2026-10-29T11:59:45.000Z');
});

test('requires explicit physical validation by default and allows policy to be configured', async () => {
  const db = operationalFixture({ sourceTimestamp: new Date('2026-10-29T11:59:45Z'), physicalValidation: null });
  const rejected = await invoke({ url: '/api/data', db });
  assert.equal(rejected.body.state, 'unavailable');
  assert.equal(rejected.body.timestamp, null);
  assert.equal(rejected.body.metrics.availability, 'PHYSICAL_VALIDATION_REQUIRED');
  assert.equal(rejected.body.metrics.latestSourceTimestamp, '2026-10-29T11:59:45.000Z');

  const accepted = await invoke({
    url: '/api/data',
    db,
    routeOptions: { snapshotPolicy: { ...loadSnapshotPolicy({}), requirePhysicalValidation: false } },
  });
  assert.equal(accepted.body.state, 'running');
  assert.equal(accepted.body.metrics.evidence.physicalValidation, false);
});

test('rejects invalid and excessively future source timestamps', async () => {
  const invalid = await invoke({ url: '/api/data', db: operationalFixture({ sourceTimestamp: 'not-a-date' }) });
  assert.equal(invalid.body.state, 'unavailable');
  assert.equal(invalid.body.timestamp, null);
  assert.equal(invalid.body.metrics.availability, 'INVALID_SOURCE_TIMESTAMP');

  const future = await invoke({ url: '/api/data', db: operationalFixture({ sourceTimestamp: new Date('2026-10-29T12:00:06Z') }) });
  assert.equal(future.body.state, 'unavailable');
  assert.equal(future.body.timestamp, null);
  assert.equal(future.body.metrics.availability, 'FUTURE_SOURCE_TIMESTAMP');
  assert.equal(future.body.metrics.latestSourceTimestamp, '2026-10-29T12:00:06.000Z');
});

test('examines only a small bounded recent window and can select an eligible record behind a rejected one', async () => {
  const seed = fixtureSeed();
  seed.operational_records.unshift({
    cpsId: 'cpslai1', recordId: 'synthetic-newest', recordType: 'telemetry', topic: 'cpslai1/data',
    sourceTimestamp: new Date('2026-10-29T11:59:50Z'), projection: { operationalState: 'RUNNING' },
    payload: { operationalState: 'RUNNING', evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', physicalValidation: true },
  });
  const response = await invoke({ url: '/api/data', db: temporaryDb(seed) });
  assert.equal(response.body.state, 'running');
  assert.equal(response.body.metrics.recordId, 'op-1');
});

test('queries exactly the five allowlisted collections with existing sanitization', async () => {
  for (const collection of CPSLAI1_SIDECAR_COLLECTIONS) {
    const response = await invoke({ url: `/api/data?collection=${collection}` });
    assert.equal(response.status, 200, collection);
    assert.equal(response.body.metrics.dataset, collection);
    assert.equal(response.body.metrics.records.length, 1);
  }
  const seed = fixtureSeed();
  const cognitive = (await invoke({ url: '/api/data?collection=cognitive_knowledge', db: temporaryDb(seed) })).body.metrics.records[0];
  const ppu = (await invoke({ url: '/api/data?collection=ppu_events', db: temporaryDb(seed) })).body.metrics.records[0];
  const episode = (await invoke({ url: '/api/data?collection=hcm_episodes', db: temporaryDb(seed) })).body.metrics.records[0];
  const knowledge = (await invoke({ url: '/api/data?collection=hcm_knowledge', db: temporaryDb(seed) })).body.metrics.records[0];
  assert.equal(cognitive.originalPayload, undefined);
  assert.equal(ppu.payload, undefined);
  assert.equal(ppu.actor, undefined);
  assert.equal(episode.originalSnapshot, undefined);
  assert.equal(episode.decisions, undefined);
  assert.equal(knowledge.originalKnowledge, undefined);
  assert.equal(knowledge.humanCuration, undefined);
  assert.equal((await invoke({ url: '/api/data?collection=system.users' })).body.error.code, 'INVALID_COLLECTION');
});

test('preserves filters, limits, and cursor pagination through the data facade', async () => {
  const seed = fixtureSeed();
  seed.ppu_events.push(
    { cpsId: 'cpslai1', eventId: 'ppu-2', operation: 'STOP', result: 'COMPLETED', occurredAt: new Date('2026-10-29T11:59:40Z') },
    { cpsId: 'cpslai1', eventId: 'ppu-3', operation: 'PLAY', result: 'COMPLETED', occurredAt: new Date('2026-10-29T11:59:50Z') },
  );
  const db = temporaryDb(seed);
  const first = await invoke({ url: '/api/data?collection=ppu_events&operation=PLAY&limit=1', db });
  assert.deepEqual(first.body.metrics.records.map(({ eventId }) => eventId), ['ppu-3']);
  assert.ok(first.body.metrics.page.nextCursor);
  const second = await invoke({ url: `/api/data?collection=ppu_events&operation=PLAY&limit=1&cursor=${first.body.metrics.page.nextCursor}`, db });
  assert.deepEqual(second.body.metrics.records.map(({ eventId }) => eventId), ['ppu-1']);
});

test('protects facade and legacy routes with the same bearer policy and remains read-only', async () => {
  assert.equal((await invoke({ url: '/api/aas', token: null })).status, 401);
  assert.equal((await invoke({ url: '/api/data', token: 'wrong' })).status, 401);
  assert.equal((await invoke({ url: '/api/data', token: 'demo' })).status, 401);
  assert.equal((await invoke({ url: '/api/data', method: 'POST' })).status, 405);
  assert.equal((await invoke({ url: '/api/v1/operational' })).status, 200);
});

test('returns an explicit service-unavailable error when MongoDB reads fail', async () => {
  const response = await invoke({ url: '/api/data', db: temporaryDb({}, { fail: true }) });
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
});

test('rejects an AAS whose bytes do not match the authorized hash', () => {
  assert.throws(
    () => loadOfficialCpsLai1Aas({ fileSystem: { readFileSync: () => Buffer.from('{"assetAdministrationShells":[],"submodels":[]}') } }),
    (error) => error.code === 'AAS_HASH_MISMATCH',
  );
});
