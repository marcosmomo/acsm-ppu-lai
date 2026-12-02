import { NextResponse } from 'next/server.js';
import { getHcmFacade } from '../../../../lib/acsm/hcmFacade.mjs';
import { projectSystemicHcmKnowledge, SYSTEMIC_HCM_CPS_IDS } from '../../../../lib/hcm/systemicKnowledge.mjs';

const DEFAULT_CPS_ID = 'cpslai1';
const localJson = (payload, status = 200) => NextResponse.json(payload, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cpsId = String(searchParams.get('cpsId') || DEFAULT_CPS_ID).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cpsId !== 'all' && !SYSTEMIC_HCM_CPS_IDS.includes(cpsId)) {
      return localJson({ ok: true, cpsId, supportedCpsIds: SYSTEMIC_HCM_CPS_IDS, records: [], distribution: 'disabled' });
    }
    const scopedCpsIds = cpsId === 'all' ? SYSTEMIC_HCM_CPS_IDS : [cpsId];

    // Read-repair materializes only explicitly associated, finalized local HCM records.
    // The operational HCM store remains read-only; the derived Level 2 store is separate.
    const facade = getHcmFacade();
    const episodes = (await facade.listEpisodes({ limit: 10000 })).filter((episode) =>
      ['closed', 'timeout'].includes(String(episode.status || '').toLowerCase()) &&
      scopedCpsIds.includes(String(episode.targetCps || episode.cpsId || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    );
    const knowledgeItems = (await Promise.all(scopedCpsIds.map((candidateCpsId) => facade.listKnowledgeItems({ cpsId: candidateCpsId })))).flat();
    const projections = [];
    for (const episodeSummary of episodes) {
      const episode = await facade.getEpisode(episodeSummary.episodeId);
      if (!episode) continue;
      for (const item of knowledgeItems) {
        if (item.episodeId !== episode.episodeId) continue;
        const projection = projectSystemicHcmKnowledge({ episode, knowledgeItem: item });
        if (projection) projections.push(projection);
      }
    }

    const consolidation = await facade.consolidateSystemicHcmProjections(projections);
    return localJson({
      ok: true,
      cpsId,
      supportedCpsIds: SYSTEMIC_HCM_CPS_IDS,
      records: await facade.listSystemicHcmKnowledge({ cpsId, limit: searchParams.get('limit') }),
      consolidation,
      distribution: 'disabled',
    });
  } catch (error) {
    return localJson({ ok: false, error: error.message || 'Systemic HCM query failed.' }, error.status || 500);
  }
}
