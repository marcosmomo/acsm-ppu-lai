import test from 'node:test';
import assert from 'node:assert/strict';

import { createQueryHandler } from '../query-api.js';
import {
  createCpsLai2SidecarRoutes,
  loadCpsLai2SnapshotPolicy,
  loadOfficialCpsLai2Aas,
} from '../../cps-lai-02-mongodb/src/sidecar-facade.js';
import {
  createCpsLai3SidecarRoutes,
  loadCpsLai3SnapshotPolicy,
  loadOfficialCpsLai3Aas,
} from '../../cps-lai-03-mongodb/src/sidecar-facade.js';

const AUTH = { mode: 'bearer', token: 'strong-test-token' };
const FIXED_NOW = new Date('2026-10-30T12:00:00.000Z');

function database(rows = [], observedFilters = []) {
  return {
    collection(name) {
      assert.equal(name, 'operational_records');
      return { find(filter) {
        observedFilters.push(filter);
        return {
          sort() { return this; },
          limit() { return this; },
          async toArray() { return structuredClone(rows); },
        };
      } };
    },
  };
}

async function invoke({ definition, url, token = AUTH.token, rows = [], observedFilters = [] }) {
  const handler = createQueryHandler({
    db: database(rows, observedFilters),
    cpsId: definition.cpsId,
    auth: AUTH,
    openapi: {},
    additionalRoutes: definition.routes({ now: () => new Date(FIXED_NOW) }),
  });
  const result = { status: null, headers: {}, body: null };
  await handler({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} }, {
    writeHead(status, headers) { result.status = status; result.headers = headers; },
    end(body) { result.body = JSON.parse(body); },
  });
  return result;
}

const definitions = [
  {
    cpsId: 'cpslai2', prefix: 'CPSLAI2', port: 3102,
    routes: createCpsLai2SidecarRoutes,
    official: loadOfficialCpsLai2Aas,
    policy: loadCpsLai2SnapshotPolicy,
  },
  {
    cpsId: 'cpslai3', prefix: 'CPSLAI3', port: 3103,
    routes: createCpsLai3SidecarRoutes,
    official: loadOfficialCpsLai3Aas,
    policy: loadCpsLai3SnapshotPolicy,
  },
];

for (const definition of definitions) {
  test(`${definition.cpsId} serves only its verified official AAS identity`, async () => {
    const official = definition.official();
    const response = await invoke({ definition, url: '/api/aas' });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, official.document);
    assert.equal(response.body.assetAdministrationShells[0].id, official.reference.aasId);
    assert.equal(response.body.assetAdministrationShells[0].assetInformation.globalAssetId, official.reference.assetId);
    assert.equal(response.headers['X-Asset-Id'], official.reference.assetId);
    assert.equal(response.headers['X-AAS-Source-SHA256'], official.hash);
    assert.equal(JSON.stringify(response.body).includes('cps-lai-01:distribution-conveyor'), false);
  });

  test(`${definition.cpsId} requires Bearer authentication for AAS and Data`, async () => {
    assert.equal((await invoke({ definition, url: '/api/aas', token: null })).status, 401);
    assert.equal((await invoke({ definition, url: '/api/data', token: null })).status, 401);
    assert.equal((await invoke({ definition, url: '/api/data', token: 'wrong' })).status, 401);
  });

  test(`${definition.cpsId} queries only records scoped to its own CPS identity`, async () => {
    const observedFilters = [];
    const response = await invoke({ definition, url: '/api/data', observedFilters });
    assert.equal(response.status, 200);
    assert.equal(response.body.equipmentType, definition.cpsId);
    assert.equal(response.body.equipmentId, definition.official().reference.assetId);
    assert.equal(response.body.state, 'unavailable');
    assert.equal(response.body.timestamp, null);
    assert.equal(response.body.metrics.availability, 'NO_PERSISTED_OPERATIONAL_DATA');
    assert.equal(observedFilters.length, 1);
    assert.equal(observedFilters[0].cpsId, definition.cpsId);
  });

  test(`${definition.cpsId} rejects recent synthetic evidence as current physical state`, async () => {
    const response = await invoke({
      definition,
      url: '/api/data',
      rows: [{
        cpsId: definition.cpsId,
        recordId: `${definition.cpsId}-synthetic`,
        sourceTimestamp: new Date('2026-10-30T11:59:50.000Z'),
        projection: { operationalState: 'RUNNING' },
        payload: { evidenceOrigin: 'DEMONSTRATION_SYNTHETIC', physicalValidation: true },
      }],
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.state, 'unavailable');
    assert.equal(response.body.timestamp, null);
    assert.equal(response.body.metrics.availability, 'SYNTHETIC_EVIDENCE');
  });

  test(`${definition.cpsId} reads physical-validation policy from its own environment prefix`, () => {
    const policy = definition.policy({
      [`${definition.prefix}_DATA_MAX_AGE_SECONDS`]: '75',
      [`${definition.prefix}_DATA_MAX_FUTURE_SKEW_SECONDS`]: '7',
      [`${definition.prefix}_DATA_REQUIRE_PHYSICAL_VALIDATION`]: 'false',
      CPSLAI1_DATA_MAX_AGE_SECONDS: '999',
    });
    assert.equal(policy.maxAgeSeconds, 75);
    assert.equal(policy.maxFutureSkewSeconds, 7);
    assert.equal(policy.requirePhysicalValidation, false);
  });
}

test('query entrypoints preserve the dedicated ports, databases, and additional routes', async () => {
  const [{ loadConfig: load2 }, { loadConfig: load3 }] = await Promise.all([
    import('../../cps-lai-02-mongodb/src/config.js'),
    import('../../cps-lai-03-mongodb/src/config.js'),
  ]);
  assert.equal(load2({ MONGODB_URI: 'mongodb://test' }).database, 'cpslai2_db');
  assert.equal(load3({ MONGODB_URI: 'mongodb://test' }).database, 'cpslai3_db');
  const source2 = await import('node:fs').then(({ readFileSync }) => readFileSync(new URL('../../cps-lai-02-mongodb/src/query-api-main.js', import.meta.url), 'utf8'));
  const source3 = await import('node:fs').then(({ readFileSync }) => readFileSync(new URL('../../cps-lai-03-mongodb/src/query-api-main.js', import.meta.url), 'utf8'));
  assert.match(source2, /defaultPort:\s*3102/);
  assert.match(source2, /config\.database !== 'cpslai2_db'/);
  assert.match(source2, /additionalRoutes:\s*createCpsLai2SidecarRoutes\(\)/);
  assert.match(source3, /defaultPort:\s*3103/);
  assert.match(source3, /config\.database !== 'cpslai3_db'/);
  assert.match(source3, /additionalRoutes:\s*createCpsLai3SidecarRoutes\(\)/);
});
