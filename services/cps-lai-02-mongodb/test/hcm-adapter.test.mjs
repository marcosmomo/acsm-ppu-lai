import test from 'node:test';
import assert from 'node:assert/strict';
import { mapMessage, storeIdempotent } from '../src/index.js';

test('HCM adapter revisions episodes and preserves immutable original knowledge', async () => {
  const rows = { hcm_episodes: [], hcm_knowledge: [] };
  const db = { collection: (name) => ({ findOne: async (key) => rows[name].find((item) => Object.entries(key).every(([field, value]) => item[field] === value)) || null, insertOne: async (document) => rows[name].push(structuredClone(document)), replaceOne: async (key, document) => { const index = rows[name].findIndex((item) => Object.entries(key).every(([field, value]) => item[field] === value)); rows[name][index] = structuredClone(document); } }) };
  const envelope = (payload) => ({ topic: 'hcm/cpslai2/test', payload, receivedAt: '2026-10-25T12:00:00Z' });
  const first = mapMessage('hcm_episode', envelope({ cpsId: 'cpslai2', episodeId: 'e1', status: 'open', trigger: 'risk', startedAt: '2026-10-25T11:00:00Z', revision: 1 }));
  await storeIdempotent(db, 'hcm_episodes', first);
  const update = mapMessage('hcm_episode', envelope({ ...first.originalSnapshot, status: 'closed', updatedAt: '2026-10-25T12:00:00Z', effectiveness: [{ result: 'effective' }], revision: 2, expectedRevision: 1 }));
  await storeIdempotent(db, 'hcm_episodes', update);
  assert.equal(rows.hcm_episodes[0].revision, 2); assert.equal(rows.hcm_episodes[0].effectiveness[0].result, 'effective');
  const knowledge = mapMessage('hcm_knowledge', envelope({ cpsId: 'cpslai2', knowledgeId: 'k1', source: 'level1', createdAt: '2026-10-25T11:00:00Z', originalKnowledge: { fact: 'original' }, provenance: { classification: 'DEMONSTRATION_SYNTHETIC', physicalValidation: false }, revision: 1 }));
  await storeIdempotent(db, 'hcm_knowledge', knowledge);
  assert.equal(rows.hcm_knowledge[0].provenance.classification, 'DEMONSTRATION_SYNTHETIC'); assert.equal(rows.hcm_knowledge[0].provenance.physicalValidation, false);
  const conflict = mapMessage('hcm_knowledge', envelope({ cpsId: 'cpslai2', knowledgeId: 'k1', source: 'level1', createdAt: '2026-10-25T11:00:00Z', originalKnowledge: { fact: 'changed' }, revision: 2, expectedRevision: 1 }));
  await assert.rejects(storeIdempotent(db, 'hcm_knowledge', conflict), { code: 'MONGODB_HCM_IMMUTABLE_CONFLICT' });
});
