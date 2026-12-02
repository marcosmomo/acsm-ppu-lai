import { NextResponse } from 'next/server.js';
import { retrieveSystemicDecisionSupport } from '../../../../../lib/hcm/systemicDecisionSupport.mjs';
import { getHcmFacade } from '../../../../../lib/acsm/hcmFacade.mjs';
import { SYSTEMIC_HCM_CPS_IDS } from '../../../../../lib/hcm/systemicKnowledge.mjs';

const DEFAULT_CPS_ID = 'cpslai1';
const normalizeCpsId = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const localJson = (payload, status = 200) => NextResponse.json(payload, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});
const optionalNumber = (value, name) => {
  if (value === null || value === '') return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) {
    const error = new Error(`${name} must be a finite number.`);
    error.status = 400;
    throw error;
  }
  return number;
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cpsId = normalizeCpsId(searchParams.get('cpsId') || DEFAULT_CPS_ID);
    if (cpsId !== 'all' && !SYSTEMIC_HCM_CPS_IDS.includes(cpsId)) {
      const error = new Error('Systemic Decision Support requires cpslai1, cpslai2, cpslai3, or all.');
      error.status = 400;
      throw error;
    }
    const contextCpsId = normalizeCpsId(searchParams.get('contextCpsId') || (cpsId === 'all' ? '' : cpsId));
    const currentContext = {
      cpsId: contextCpsId,
      operationalState: searchParams.get('operationalState') || undefined,
      dominantLoss: searchParams.get('dominantLoss') || undefined,
      oee: optionalNumber(searchParams.get('oee'), 'oee'),
      trend: searchParams.get('trend') || undefined,
      learningPattern: searchParams.get('learningPattern') || undefined,
      recommendation: searchParams.get('recommendation') || undefined,
      decision: searchParams.get('decision') || undefined,
      search: searchParams.get('search') || undefined,
    };
    const records = await getHcmFacade().listSystemicHcmKnowledge({ cpsId, limit: 500 });
    const decisionSupport = retrieveSystemicDecisionSupport({
      records,
      currentContext,
      scopeCpsIds: cpsId === 'all' ? SYSTEMIC_HCM_CPS_IDS : [cpsId],
      currentEpisodeId: searchParams.get('currentEpisodeId') || '',
      currentKnowledgeId: searchParams.get('currentKnowledgeId') || '',
      limit: optionalNumber(searchParams.get('limit'), 'limit'),
    });
    return localJson({ ok: true, mode: 'read_only', source: 'systemic_hcm_only', cpsId, decisionSupport });
  } catch (error) {
    console.error('[HCM_LEVEL2_DECISION_SUPPORT]', error?.message || error);
    return localJson({ ok: false, error: error.message || 'Systemic Decision Support query failed.' }, error.status || 500);
  }
}
