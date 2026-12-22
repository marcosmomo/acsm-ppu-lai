import {
  ensureGovernanceProfile,
  getGovernanceProfile,
  updateGovernanceProfile,
} from '../../../../../services/governance/governanceStore';
import { assertPolicyRevisionPlugPhase } from '../../../../../lib/governance/policyRevisionLifecycleGuard.mjs';
import { jsonError, jsonOk, readJsonBody } from '../../_response';

export async function GET(_request, { params }) {
  try {
    const { cpsId } = await params;
    return jsonOk(getGovernanceProfile(cpsId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request, { params }) {
  try {
    const { cpsId } = await params;
    const body = await readJsonBody(request);
    if (body?.updatePolicies) {
      if (!body?.profileId || !body?.plugCycleId || !body?.plugEventId) {
        const error = new Error('Complete Governance Profile identity is required.');
        error.status = 400;
        error.details = { code: 'GOVERNANCE_IDENTITY_REQUIRED' };
        throw error;
      }
      const current = getGovernanceProfile(cpsId);
      if (current?.pendingRevision?.profileId === body.profileId) {
        assertPolicyRevisionPlugPhase(cpsId, body);
      }
      return jsonOk(
        updateGovernanceProfile(
          cpsId,
          body?.policies || {},
          body?.updatedBy || 'human-operator',
          {
            profileId: body?.profileId || null,
            plugCycleId: body?.plugCycleId || null,
            plugEventId: body?.plugEventId || null,
          }
        )
      );
    }
    // Legacy POST remains read-only; only an explicit lifecycle Plug event
    // in /api/acsm/plug may create a governance profile.
    return jsonOk(ensureGovernanceProfile(cpsId), 200);
  } catch (error) {
    return jsonError(error);
  }
}
