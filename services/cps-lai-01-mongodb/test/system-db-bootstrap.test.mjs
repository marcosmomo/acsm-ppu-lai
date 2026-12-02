import assert from 'node:assert/strict';
import test from 'node:test';
import { ACSM_MONGODB_COLLECTIONS } from '../../../lib/acsm/mongodbPersistence.mjs';
import { bootstrapSystemDatabase, SYSTEM_DATABASE, validateSystemMongoUri } from '../src/system-db-bootstrap.js';

function fakeClient() {
  const names = new Set();
  const created = [];
  let closed = false;
  const db = {
    listCollections: () => ({ toArray: async () => [...names].map((name) => ({ name })) }),
    async createCollection(name, options) { names.add(name); created.push({ name, options }); },
  };
  return {
    names, created, db,
    client: {
      async connect() {},
      db(name) { assert.equal(name, SYSTEM_DATABASE); return db; },
      async close() { closed = true; },
      get closed() { return closed; },
    },
  };
}

test('system database bootstrap is local-only, additive and idempotent', async () => {
  assert.equal(validateSystemMongoUri(), 'mongodb://127.0.0.1:27017');
  assert.throws(() => validateSystemMongoUri('mongodb://192.168.1.20:27017'), /LOOPBACK_REQUIRED/);
  const fake = fakeClient();
  const result = await bootstrapSystemDatabase({ clientFactory: () => fake.client });
  assert.equal(result.database, 'acsm_ppu_lai_db');
  assert.equal(result.created.length, ACSM_MONGODB_COLLECTIONS.length);
  assert.deepEqual([...fake.names].sort(), [...ACSM_MONGODB_COLLECTIONS].sort());
  assert.equal(fake.client.closed, true);

  const second = fakeClient();
  for (const name of ACSM_MONGODB_COLLECTIONS) second.names.add(name);
  const idempotent = await bootstrapSystemDatabase({ clientFactory: () => second.client });
  assert.deepEqual(idempotent.created, []);
  assert.deepEqual(second.created, []);
});
