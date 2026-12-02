import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { loadConfig, validateConfig } from '../config.js';
import { ACSM_SYSTEM_IDENTITY, createAcsmSystemHandler } from '../facade.js';

class Collection {
  constructor(documents = []) { this.documents = structuredClone(documents); }
  find() { return { toArray: async () => structuredClone(this.documents) }; }
  async findOne(filter) { return structuredClone(this.documents.find((item) => Object.entries(filter).every(([key, value]) => item[key] === value)) || null); }
}
class Db {
  constructor(seed = {}) { this.seed = seed; this.read = []; }
  collection(name) { this.read.push(name); return new Collection(this.seed[name] || []); }
}

async function invoke(path, { token = 'strong-system-query-token-for-tests', method = 'GET', db = new Db() } = {}) {
  const result = { status: 0, headers: {}, body: null };
  const handler = createAcsmSystemHandler({ db, token: 'strong-system-query-token-for-tests' });
  await handler({ method, url: path, headers: token ? { authorization: `Bearer ${token}` } : {} }, {
    writeHead(status, headers) { result.status = status; result.headers = headers; },
    end(body) { result.body = JSON.parse(body); },
  });
  return { ...result, db };
}

test('configuration fixes loopback, port 3110, strong bearer and acsm_ppu_lai_db', () => {
  const config = validateConfig(loadConfig({
    ACSM_SYSTEM_QUERY_API_ENABLED: 'true',
    ACSM_SYSTEM_QUERY_API_TOKEN: 'strong-system-query-token-for-tests',
  }));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 3110);
  assert.equal(config.database, 'acsm_ppu_lai_db');
  assert.throws(() => validateConfig({ ...config, database: 'cpslai1_db' }));
  assert.throws(() => validateConfig({ ...config, token: 'demo' }));
});

test('description and service catalog expose distinct ACSM identity without AAS or ECLASS claims', async () => {
  const description = await invoke('/api/description');
  assert.equal(description.status, 200);
  assert.deepEqual({ slug: description.body.slug, name: description.body.name, assetType: description.body.assetType }, ACSM_SYSTEM_IDENTITY);
  assert.equal(description.body.aasId, null);
  assert.equal(description.body.eclassIrdi, null);
  const services = await invoke('/api/services');
  assert.equal(services.status, 200);
  assert.deepEqual(services.body.services.map(({ id }) => id), ['operational-state', 'governance', 'hcm', 'analytics']);
  assert.doesNotMatch(JSON.stringify(services.body), /ppu_outbox|cognitive_ingestion_queue/);
});

test('all routes require Bearer and all write methods are rejected', async () => {
  assert.equal((await invoke('/api/data', { token: null })).status, 401);
  assert.equal((await invoke('/api/services', { token: 'wrong' })).status, 401);
  assert.equal((await invoke('/api/data', { method: 'POST' })).status, 405);
});

test('system data summary returns unavailable and empty real sections when Stores have no records', async () => {
  const result = await invoke('/api/data');
  assert.equal(result.status, 200);
  assert.equal(result.body.state, 'unavailable');
  assert.deepEqual(result.body.data, { operationalStates: [], systemAnalytics: [], hcmEpisodes: [], governanceProfiles: [] });
  assert.deepEqual(new Set(result.db.read), new Set(['cps_operational_state', 'system_analytics_state', 'hcm_episodes', 'governance_profiles']));
  assert.equal(result.body.provenance.database, 'acsm_ppu_lai_db');
});

test('system data summary returns only sanitized persisted values without internal secrets', async () => {
  const db = new Db({
    cps_operational_state: [{ _id: 'cpslai2', cpsId: 'cpslai2', updatedAt: '2026-10-30T10:00:00Z', state: 'unavailable', token: 'hidden' }],
    system_analytics_state: [{ _id: 'acsm-system-analytics-latest', stateId: 'latest', updatedAt: '2026-10-30T10:00:00Z', latest: { calculatedAt: '2026-10-30T10:00:00Z', analytics: { cpsCount: 3 }, processedKeys: ['hidden'] } }],
    hcm_episodes: [{ episodeId: 'ep-1', openedAt: '2026-10-30T09:00:00Z', targetCps: 'cpslai2', notes: 'private' }],
    governance_profiles: [{ profileId: 'gov-1', updatedAt: '2026-10-30T08:00:00Z', cpsId: 'cpslai2', status: 'APPROVED', secret: 'hidden' }],
  });
  const result = await invoke('/api/data', { db });
  assert.equal(result.body.state, 'available');
  assert.equal(result.body.data.operationalStates[0].state, 'unavailable');
  assert.equal(result.body.data.governanceProfiles[0].profileId, 'gov-1');
  assert.doesNotMatch(JSON.stringify(result.body), /hidden|private|processedKeys|token|notes/);
});

test('additional governance, HCM and analytics endpoints read only their effective collections', async () => {
  for (const [path, collection] of [
    ['/api/governance/profiles', 'governance_profiles'],
    ['/api/hcm/episodes', 'hcm_episodes'],
    ['/api/analytics/latest', 'system_analytics_state'],
  ]) {
    const result = await invoke(path);
    assert.equal(result.status, 200);
    assert.deepEqual(result.db.read, [collection]);
    assert.equal(result.body.provenance.readOnly, true);
  }
});

test('publication templates preserve the ACSM identity and make no AAS or ECLASS claim', () => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const registration = JSON.parse(fs.readFileSync(path.join(root, 'docs/registration/acsm-ppu-lai-m2m-register.template.json'), 'utf8'));
  const equipment = JSON.parse(fs.readFileSync(path.join(root, 'docs/registration/acsm-ppu-lai-sidecar-equipment.template.json'), 'utf8'));
  assert.equal(registration.equipmentSlug, 'acsm-ppu-lai');
  assert.equal(registration.assetType, 'ManufacturingLifecycleManagementSystem');
  assert.equal(registration.baseUrl, 'http://127.0.0.1:3110');
  assert.equal(equipment.id, 'acsm-ppu-lai');
  assert.equal(equipment.baseUrl, 'http://127.0.0.1:3110');
  assert.equal(Object.hasOwn(registration, 'aasId'), false);
  assert.equal(Object.hasOwn(registration, 'eclassIrdi'), false);
  assert.equal(Object.hasOwn(equipment, 'eclassIrdi'), false);
});
