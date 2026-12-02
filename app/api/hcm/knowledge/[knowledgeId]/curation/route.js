import { getHcmFacade } from '../../../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk, readJsonBody } from '../../../_response';

export async function POST(request, { params }) {
  try {
    const { knowledgeId } = await params;
    const body = await readJsonBody(request);
    return jsonOk(await getHcmFacade().curateKnowledgeItem(knowledgeId, body, {
      authenticatedIdentity: request.authenticatedIdentity || request.auth || null,
    }));
  } catch (error) {
    return jsonError(error);
  }
}
