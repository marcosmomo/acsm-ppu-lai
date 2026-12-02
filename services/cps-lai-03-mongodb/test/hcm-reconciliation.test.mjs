import test from 'node:test';
import assert from 'node:assert/strict';
import { mapMessage, storeIdempotent } from '../src/index.js';
import { projectLocalHcm } from '../../cps-lai-mongodb-common/hcmSync.js';

function memoryDb() {
  const documents = new Map();
  return { collection(name) { const rows = documents.get(name) || []; documents.set(name, rows); return {
    async findOne(key) { return rows.find((row) => Object.entries(key).every(([field, value]) => row[field] === value)) || null; },
    async updateOne(key, update) { if (await this.findOne(key)) return { upsertedCount: 0 }; rows.push(structuredClone(update.$setOnInsert)); return { upsertedCount: 1 }; },
    async replaceOne(key, document) { const index = rows.findIndex((row) => Object.entries(key).every(([field, value]) => row[field] === value)); rows[index] = structuredClone(document); }
  }; } };
}

test('CPS-LAI-03 reconciles HCM revisions while preserving original knowledge and links', async () => {
  const timestamp = '2026-10-25T12:00:00.000Z';
  const projected = projectLocalHcm({
    knowledgeItems: [{ cpsId: 'cpslai3', knowledgeId: 'knowledge-1', episodeId: 'episode-1', originalKnowledge: { finding: 'stable' } }],
    episodes: [{ targetCps: 'cpslai3', episodeId: 'episode-1' }],
    events: [{ episodeId: 'episode-1', eventType: 'ppu_event', content: { eventId: 'ppu-1' } }],
    decisions: [{ episodeId: 'episode-1', decision: 'approved' }],
    effectiveness: [{ episodeId: 'episode-1', score: 0.9 }]
  }, 'cpslai3');
  assert.deepEqual(projected.episodes[0].knowledgeIds, ['knowledge-1']);
  assert.deepEqual(projected.episodes[0].ppuEventIds, ['ppu-1']);
  assert.equal(projected.episodes[0].decisions.length, 1);
  assert.equal(projected.episodes[0].effectiveness.length, 1);

  const db = memoryDb();
  const knowledge = (revision, expectedRevision, originalKnowledge = { finding: 'stable' }) => mapMessage('hcm_knowledge', { topic: 'hcm/cpslai3/knowledge', payload: { cpsId: 'cpslai3', knowledgeId: 'knowledge-1', source: 'reasoning', createdAt: timestamp, revision, expectedRevision, originalKnowledge, humanCuration: { status: revision === 1 ? 'pending' : 'reviewed' } } });
  assert.equal((await storeIdempotent(db, 'hcm_knowledge', knowledge(1, 0))).created, true);
  const revised = await storeIdempotent(db, 'hcm_knowledge', knowledge(2, 1));
  assert.equal(revised.document.revision, 2);
  assert.deepEqual(revised.document.originalKnowledge, { finding: 'stable' });
  await assert.rejects(() => storeIdempotent(db, 'hcm_knowledge', knowledge(3, 2, { finding: 'changed' })), /MONGODB_HCM_IMMUTABLE_CONFLICT/);

  const episode = (revision, expectedRevision) => mapMessage('hcm_episode', { topic: 'hcm/cpslai3/episode', payload: { cpsId: 'cpslai3', episodeId: 'episode-1', status: 'open', trigger: 'governance', startedAt: timestamp, updatedAt: timestamp, revision, expectedRevision, knowledgeIds: ['knowledge-1'], ppuEventIds: ['ppu-1'], decisions: projected.episodes[0].decisions, effectiveness: projected.episodes[0].effectiveness } });
  await storeIdempotent(db, 'hcm_episodes', episode(1, 0));
  const episodeRevised = await storeIdempotent(db, 'hcm_episodes', episode(2, 1));
  assert.equal(episodeRevised.document.revision, 2);
  assert.deepEqual(episodeRevised.document.ppuEventIds, ['ppu-1']);
});
