import { getHcmFacade } from '../../../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk, readJsonBody } from '../../../_response.js';

export async function POST(request, { params }) {
  try {
    const { knowledgeId } = await params;
    const body = await readJsonBody(request);
    const result = await getHcmFacade().associateKnowledgeItem(knowledgeId, body);
    return jsonOk(result, result.reused ? 200 : 201);
  } catch (error) {
    return jsonError(error);
  }
}
