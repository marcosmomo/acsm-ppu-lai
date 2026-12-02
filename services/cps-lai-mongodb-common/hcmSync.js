import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');
const stable = (value) => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const fingerprint = (value) => createHash('sha256').update(stable(value)).digest('hex');
const readJson = async (file, fallback) => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; } };
const writeJson = async (file, value) => { await fs.mkdir(path.dirname(file), { recursive: true }); const temporary = `${file}.${process.pid}.tmp`; await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`); await fs.rename(temporary, file); };

export function projectLocalHcm(raw = {}, cpsId) {
  const normalizedCpsId = normalize(cpsId);
  const events = Array.isArray(raw.events) ? raw.events : [];
  const decisions = Array.isArray(raw.decisions) ? raw.decisions : [];
  const effectiveness = Array.isArray(raw.effectiveness) ? raw.effectiveness : [];
  const knowledge = (Array.isArray(raw.knowledgeItems) ? raw.knowledgeItems : []).filter((item) => normalize(item.cpsId) === normalizedCpsId);
  const knowledgeByEpisode = new Map();
  for (const item of knowledge) if (item.episodeId) knowledgeByEpisode.set(item.episodeId, [...(knowledgeByEpisode.get(item.episodeId) || []), item]);
  const episodes = (Array.isArray(raw.episodes) ? raw.episodes : []).filter((item) => normalize(item.targetCps || item.cpsId) === normalizedCpsId).map((episode) => {
    const episodeEvents = events.filter((item) => item.episodeId === episode.episodeId);
    return { ...episode, cpsId: normalizedCpsId, events: episodeEvents, decisions: decisions.filter((item) => item.episodeId === episode.episodeId), effectiveness: effectiveness.filter((item) => item.episodeId === episode.episodeId), knowledgeIds: (knowledgeByEpisode.get(episode.episodeId) || []).map((item) => item.knowledgeId), ppuEventIds: episodeEvents.filter((item) => item.eventType === 'ppu_event').map((item) => item.content?.eventId).filter(Boolean), provenance: { ...(episode.provenance || {}), publisher: `${normalizedCpsId}-local-hcm`, store: 'hcm-store.json' } };
  });
  return { episodes, knowledge };
}

export async function startLocalHcmSync({ cpsId, adapter, storePath, statePath, pollMs = 2000, logger = console }) {
  let state = await readJson(statePath, null);
  const synchronize = async () => {
    const current = projectLocalHcm(await readJson(storePath, {}), cpsId);
    if (!state) {
      state = { version: 1, initializedAt: new Date().toISOString(), episodes: {}, knowledge: {} };
      for (const item of current.episodes) state.episodes[item.episodeId] = { revision: 0, hash: fingerprint(item) };
      for (const item of current.knowledge) state.knowledge[item.knowledgeId] = { revision: 0, hash: fingerprint(item) };
      await writeJson(statePath, state);
      logger.log(`[${cpsId.toUpperCase()}_HCM_BASELINE] episodes=${current.episodes.length} knowledge=${current.knowledge.length} historicalMigration=false`);
      return;
    }
    for (const item of current.knowledge) {
      const previous = state.knowledge[item.knowledgeId] || { revision: 0, hash: null }; const currentHash = fingerprint(item); if (currentHash === previous.hash) continue;
      const revision = previous.revision + 1; await adapter.acceptKnowledge({ ...item, cpsId, originalKnowledge: item.originalKnowledge || item, revision, expectedRevision: previous.revision, provenance: { ...(item.provenance || {}), publisher: `${cpsId}-local-hcm`, store: 'hcm-store.json' } });
      state.knowledge[item.knowledgeId] = { revision, hash: currentHash }; await writeJson(statePath, state);
    }
    for (const item of current.episodes) {
      const previous = state.episodes[item.episodeId] || { revision: 0, hash: null }; const currentHash = fingerprint(item); if (currentHash === previous.hash) continue;
      const revision = previous.revision + 1; await adapter.acceptEpisode({ ...item, cpsId, revision, expectedRevision: previous.revision });
      state.episodes[item.episodeId] = { revision, hash: currentHash }; await writeJson(statePath, state);
    }
  };
  await synchronize();
  const timer = setInterval(() => void synchronize().catch((error) => logger.error(`[${cpsId.toUpperCase()}_HCM_SYNC_ERROR]`, error.message)), Math.max(500, Number(pollMs)));
  return { synchronize, async close() { clearInterval(timer); await adapter.close(); } };
}
