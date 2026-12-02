import { approveGovernanceProfile } from '../../../../../../services/governance/governanceStore';
import { jsonError, jsonOk, readJsonBody } from '../../../_response';

export async function POST(request, { params }) {
  try {
    const { cpsId } = await params;
    const body = await readJsonBody(request);
    if (!body?.profileId || !body?.plugCycleId || !body?.plugEventId) {
      const error = new Error('Complete Governance Profile identity is required.');
      error.status = 400;
      error.details = { code: 'GOVERNANCE_IDENTITY_REQUIRED' };
      throw error;
    }
    return jsonOk(await approveGovernanceProfile(cpsId, body?.approvedBy || 'human-operator', {
      profileId: body?.profileId || null,
      plugCycleId: body?.plugCycleId || null,
      plugEventId: body?.plugEventId || null,
    }));
  } catch (error) {
    return jsonError(error);
  }
}
