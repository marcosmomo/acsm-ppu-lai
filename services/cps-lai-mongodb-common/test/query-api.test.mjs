import test from 'node:test';
import assert from 'node:assert/strict';
import { authorize, createQueryHandler, loadQueryApiConfig, queryResource, RESOURCES } from '../query-api.js';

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

function temporaryDb(seed) {
  return { collection(name) { return { find(filter) {
    let rows = structuredClone(seed[name] || []).filter((row) => matches(row, filter));
    return { sort(spec) { const fields = Object.entries(spec); rows.sort((a, b) => { for (const [field, direction] of fields) { const result = compare(a[field], b[field]); if (result) return result * direction; } return 0; }); return this; }, limit(count) { rows = rows.slice(0, count); return this; }, async toArray() { return rows; } };
  } }; } };
}

const operational = (cpsId, recordId, timestamp, extra = {}) => ({
  cpsId, recordId, recordType: 'data', topic: `${cpsId}/data`, sourceTimestamp: new Date(timestamp), receivedAt: new Date(timestamp),
  payload: { temperature: 20, password: 'must-not-leak' }, provenance: { sourceTopic: `${cpsId}/data`, ownerEmail: 'hidden@example.test' },
  dataSpace: { resourceId: `urn:test:${recordId}`, catalog: 'operational', contentHash: recordId }, ...extra,
});

test('server-fixed cpsId isolates a temporary database and redacts nested secrets', async () => {
  const db = temporaryDb({ operational_records: [
    operational('cpslai1', 'one', '2026-10-26T10:00:00Z'),
    operational('cpslai2', 'foreign', '2026-10-26T11:00:00Z'),
  ] });
  const result = await queryResource({ db, cpsId: 'cpslai1', resource: RESOURCES['/api/v1/operational'], url: new URL('http://local/api/v1/operational') });
  assert.deepEqual(result.data.map(({ recordId }) => recordId), ['one']);
  assert.equal(result.data[0].payload.password, undefined);
  assert.equal(result.data[0].provenance.ownerEmail, undefined);
  assert.equal(result.cps.id, 'cpslai1');
});

test('pagination is bounded, stable, temporal, and cursor based', async () => {
  const db = temporaryDb({ operational_records: [
    operational('cpslai1', 'a', '2026-10-26T10:00:00Z'),
    operational('cpslai1', 'b', '2026-10-26T11:00:00Z'),
    operational('cpslai1', 'c', '2026-10-26T12:00:00Z'),
  ] });
  const resource = RESOURCES['/api/v1/operational'];
  const first = await queryResource({ db, cpsId: 'cpslai1', resource, url: new URL('http://local/api/v1/operational?limit=2') });
  assert.deepEqual(first.data.map(({ recordId }) => recordId), ['c', 'b']);
  assert.ok(first.page.nextCursor);
  const second = await queryResource({ db, cpsId: 'cpslai1', resource, url: new URL(`http://local/api/v1/operational?limit=2&cursor=${first.page.nextCursor}`) });
  assert.deepEqual(second.data.map(({ recordId }) => recordId), ['a']);
  assert.equal(second.page.nextCursor, null);
});

test('identifier, time, and resource-specific filters are combined', async () => {
  const db = temporaryDb({ ppu_events: [
    { cpsId: 'cpslai3', eventId: 'p1', operation: 'PLAY', result: 'COMPLETED', occurredAt: new Date('2026-10-26T10:00:00Z'), actor: { email: 'private' }, payload: { raw: true } },
    { cpsId: 'cpslai3', eventId: 'p2', operation: 'STOP', result: 'COMPLETED', occurredAt: new Date('2026-10-26T11:00:00Z') },
  ] });
  const url = new URL('http://local/api/v1/ppu/events?id=p1&operation=PLAY&from=2026-10-26T09:00:00Z&to=2026-10-26T10:30:00Z');
  const result = await queryResource({ db, cpsId: 'cpslai3', resource: RESOURCES['/api/v1/ppu/events'], url });
  assert.deepEqual(result.data.map(({ eventId }) => eventId), ['p1']);
  assert.equal(result.data[0].actor, undefined);
  assert.equal(result.data[0].payload, undefined);
});

test('HCM raw and curation fields are never returned', async () => {
  const db = temporaryDb({ hcm_knowledge: [{ cpsId: 'cpslai2', knowledgeId: 'hk1', source: 'human', createdAt: new Date('2026-10-26T10:00:00Z'), originalKnowledge: { diagnosis: 'secret' }, humanCuration: { reviewer: 'private' }, curationHistory: [{ email: 'private' }], contentSignature: 'hash' }] });
  const result = await queryResource({ db, cpsId: 'cpslai2', resource: RESOURCES['/api/v1/hcm/knowledge'], url: new URL('http://local/api/v1/hcm/knowledge?id=hk1') });
  assert.equal(result.data[0].originalKnowledge, undefined);
  assert.equal(result.data[0].humanCuration, undefined);
  assert.equal(result.data[0].curationHistory, undefined);
  assert.equal(result.data[0].contentSignature, 'hash');
});

test('authentication is opt-in configurable and bearer comparison is exact', () => {
  const config = loadQueryApiConfig({ CPSLAI1_QUERY_API_ENABLED: 'true', CPSLAI1_QUERY_API_TOKEN: 'correct' }, 'CPSLAI1', 3101);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(authorize({ authorization: 'Bearer correct' }, config.auth), true);
  assert.equal(authorize({ authorization: 'Bearer wrong' }, config.auth), false);
  assert.throws(() => loadQueryApiConfig({ CPSLAI1_QUERY_API_ENABLED: 'true' }, 'CPSLAI1', 3101), /TOKEN is required/);
  assert.throws(() => loadQueryApiConfig({ CPSLAI1_QUERY_API_ENABLED: 'true', CPSLAI1_QUERY_API_TOKEN: 'demo' }, 'CPSLAI1', 3101), /demo token/);
  assert.throws(() => loadQueryApiConfig({ CPSLAI1_QUERY_API_ENABLED: 'true', CPSLAI1_QUERY_API_AUTH_MODE: 'none' }, 'CPSLAI1', 3101), /Anonymous query access/);
  const localDemo = loadQueryApiConfig({
    CPSLAI1_QUERY_API_ENABLED: 'true',
    CPSLAI1_QUERY_API_PROFILE: 'development-local',
    CPSLAI1_QUERY_API_HOST: '127.0.0.1',
    CPSLAI1_QUERY_API_TOKEN: 'demo',
  }, 'CPSLAI1', 3101);
  assert.equal(localDemo.auth.token, 'demo');
  assert.throws(() => loadQueryApiConfig({
    CPSLAI1_QUERY_API_ENABLED: 'true',
    CPSLAI1_QUERY_API_PROFILE: 'development-local',
    CPSLAI1_QUERY_API_HOST: '0.0.0.0',
    CPSLAI1_QUERY_API_TOKEN: 'demo',
  }, 'CPSLAI1', 3101), /demo token/);
});

test('HTTP handler protects data routes and exposes no write method', async () => {
  const db = temporaryDb({ operational_records: [] });
  const invoke = async (method, authorization = undefined) => {
    const result = { status: null, headers: null, body: null };
    const response = { writeHead(status, headers) { result.status = status; result.headers = headers; }, end(body) { result.body = JSON.parse(body); } };
    await createQueryHandler({ db, cpsId: 'cpslai1', auth: { mode: 'bearer', token: 'correct' }, openapi: {} })({ method, url: '/api/v1/operational', headers: authorization ? { authorization } : {} }, response);
    return result;
  };
  assert.equal((await invoke('GET')).status, 401);
  assert.equal((await invoke('POST', 'Bearer correct')).status, 405);
  assert.equal((await invoke('GET', 'Bearer correct')).status, 200);
});
