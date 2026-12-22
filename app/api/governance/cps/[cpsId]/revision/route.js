import { createGovernanceProfileRevision } from '../../../../../../services/governance/governanceStore';
import { assertPolicyRevisionPlugPhase } from '../../../../../../lib/governance/policyRevisionLifecycleGuard.mjs';
import { jsonError, jsonOk, readJsonBody } from '../../../_response';

export async function POST(request, { params }) {
  try {
    const { cpsId } = await params;
    const body = await readJsonBody(request);
    if (!body?.profileId || !body?.plugCycleId || !body?.plugEventId) {
      const error = new Error('Complete active Governance Profile identity is required.');
      error.status = 400;
      error.details = { code: 'GOVERNANCE_IDENTITY_REQUIRED' };
      throw error;
    }
    const expected = { profileId: body.profileId, plugCycleId: body.plugCycleId, plugEventId: body.plugEventId };
    assertPolicyRevisionPlugPhase(cpsId, expected);
    return jsonOk(createGovernanceProfileRevision(cpsId, expected), 201);
  } catch (error) {
    return jsonError(error);
  }
}
