import { transitionPlugAssetLifecycle, getPlugState } from './plugStore.mjs';
import {
  closeGovernancePlugCycleCorrelated,
  validateGovernancePlugCycleForUnplug,
} from '../../services/governance/governanceStore.js';

export const executeAcsmUnplug = (cpsId, identity = {}, timestamp = new Date().toISOString(), unplugEventId = '') => {
  const registered = (getPlugState().assets || []).some((asset) =>
    [asset?.cps?.cpsId, asset?.cps?.id, asset?.interfaces?.baseTopic]
      .some((value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '') ===
        String(cpsId || '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
  );
  if (!registered) return { ok: false, cpsId, reason: 'CPS_NOT_REGISTERED' };
  const correlated = { ...identity, cpsId };
  const validation = validateGovernancePlugCycleForUnplug({ ...correlated, unplugEventId });
  const transition = transitionPlugAssetLifecycle(cpsId, 'unplug', timestamp);
  if (!transition.ok) return transition;

  const governance = closeGovernancePlugCycleCorrelated({
    ...correlated,
    unplugEventId,
    unplugEvidence: { accepted: true, transitionId: `acsm-unplug:${unplugEventId}` },
    closedBy: 'lifecycle-unplug',
  });
  return {
    ok: true,
    cpsId: transition.cpsId,
    lifecyclePhase: 'unplug',
    operationalState: 'unplugged',
    governanceStatus: governance.governanceStatus,
    plugCycleStatus: governance.profile?.plugCycleStatus || 'CLOSED',
    idempotent: validation.idempotent === true || governance.idempotent === true,
    state: getPlugState(),
  };
};
