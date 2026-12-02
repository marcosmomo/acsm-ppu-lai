import { getPlugState } from '../../../../../../lib/acsm/plugStore.mjs';
import { evaluateActiveLifecyclePlayGate } from '../../../../../../lib/governance/playGateService.mjs';
import { getActiveGovernanceProfile } from '../../../../../../services/governance/governanceStore.js';
import { jsonError, jsonOk, readJsonBody } from '../../../_response.js';

export async function POST(request, { params }) {
  try {
    const { cpsId } = await params;
    const expected = await readJsonBody(request);
    const result = evaluateActiveLifecyclePlayGate({
      cpsId, expected, getActiveGovernanceProfile, getPlugState,
    });
    return jsonOk(result, result.status);
  } catch (error) {
    return jsonError(error);
  }
}
