import { getPlugState } from '../acsm/plugStore.mjs';
import { normalizeCpsId } from '../acsm/config.js';

export function assertPolicyRevisionPlugPhase(cpsId, expected = {}) {
  const key = normalizeCpsId(cpsId);
  const asset = (getPlugState()?.assets || []).find((item) =>
    normalizeCpsId(item?.cps?.cpsId || item?.cps?.id || item?.interfaces?.baseTopic) === key
  );
  const phase = String(asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || '').trim().toLowerCase();
  const governance = asset?.governance || {};
  const identityMatches = governance.consistency === 'CONSISTENT' &&
    governance.plugCycleId === expected.plugCycleId &&
    governance.plugEventId === expected.plugEventId;
  if (!asset || phase !== 'plug' || !identityMatches) {
    const error = new Error('Policy revisions can only be managed in the matching active Plug phase.');
    error.status = 409;
    error.details = {
      code: 'GOVERNANCE_REVISION_REQUIRES_ACTIVE_PLUG_PHASE',
      cpsId: key,
      lifecyclePhase: phase || null,
      plugCycleId: governance.plugCycleId || null,
    };
    throw error;
  }
  return { cpsId: key, plugCycleId: governance.plugCycleId, plugEventId: governance.plugEventId };
}
