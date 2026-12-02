import { normalizeCognitiveProvenance } from '../../../lib/hcm/cognitiveProvenance.mjs';
import { buildHcmEpisode, buildHcmKnowledge } from './model.js';

const EVENT_TYPES = new Set(['learning', 'reasoning', 'prediction', 'recommendation', 'decision', 'action', 'feedback', 'human_observation', 'effectiveness', 'experience_learned', 'ppu_event', 'state_update', 'governance_profile_created', 'governance_profile_approved', 'governance_profile_rejected', 'governance_check', 'governance_human_decision', 'governed_action_executed', 'knowledge_curated']);

export class HcmSnapshotError extends Error {
  constructor(code) { super(`HCM snapshot rejected: ${code}`); this.name = 'HcmSnapshotError'; this.code = code; }
}

const revisionOf = (snapshot) => {
  const revision = Number(snapshot.revision || 1);
  const expectedRevision = snapshot.expectedRevision === undefined ? revision - 1 : Number(snapshot.expectedRevision);
  if (!Number.isInteger(revision) || revision < 1 || !Number.isInteger(expectedRevision) || expectedRevision < 0) throw new HcmSnapshotError('invalid_revision');
  return { revision, expectedRevision };
};

export function mapHcmEpisode(snapshot, receivedAt = new Date()) {
  if (!snapshot?.episodeId || !['open', 'closed', 'timeout'].includes(snapshot.status) || !snapshot.trigger) throw new HcmSnapshotError('invalid_episode');
  if (String(snapshot.targetCps || snapshot.cpsId).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1') !== 'cpslai1') throw new HcmSnapshotError('cps_id_mismatch');
  const invalidEvent = (snapshot.events || []).find((event) => !event.eventId || event.episodeId !== snapshot.episodeId || !EVENT_TYPES.has(event.eventType));
  if (invalidEvent) throw new HcmSnapshotError('invalid_episode_event');
  const { revision, expectedRevision } = revisionOf(snapshot);
  const knowledgeIds = [...new Set([...(snapshot.knowledgeIds || []), ...(snapshot.knowledgeItems || []).map(({ knowledgeId }) => knowledgeId).filter(Boolean)])];
  const ppuEventIds = [...new Set([...(snapshot.ppuEventIds || []), ...(snapshot.events || []).filter(({ eventType }) => eventType === 'ppu_event').map(({ content }) => content?.eventId).filter(Boolean)])];
  const cognitiveKnowledgeIds = [...new Set(snapshot.cognitiveKnowledgeIds || knowledgeIds)];
  const document = buildHcmEpisode({
    ...snapshot, cpsId: 'cpslai1', revision, knowledgeIds, ppuEventIds, cognitiveKnowledgeIds,
    originalSnapshot: snapshot,
    provenance: { ...snapshot.provenance, publisher: snapshot.source || 'hcm', classification: snapshot.provenance?.classification || 'UNKNOWN', persistedAt: new Date(receivedAt).toISOString() },
    updatedAt: snapshot.updatedAt || receivedAt,
  }, new Date(receivedAt));
  return { document, expectedRevision };
}

export function mapHcmKnowledge(snapshot, receivedAt = new Date()) {
  if (!snapshot?.knowledgeId || !snapshot.originalKnowledge || String(snapshot.cpsId).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1') !== 'cpslai1') throw new HcmSnapshotError('invalid_knowledge');
  const { revision, expectedRevision } = revisionOf(snapshot);
  const normalized = normalizeCognitiveProvenance(snapshot.provenance || snapshot.originalKnowledge.provenance || snapshot.originalKnowledge.evidence || {}, { origin: snapshot.source, timestamp: snapshot.timestamp || snapshot.createdAt });
  const document = buildHcmKnowledge({ ...snapshot, cpsId: 'cpslai1', revision, provenance: { ...snapshot.provenance, ...normalized }, updatedAt: receivedAt }, new Date(receivedAt));
  return { document, expectedRevision };
}
