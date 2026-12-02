import { getHcmFacade } from '../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk, readJsonBody } from '../_response.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const facade = getHcmFacade();
    return jsonOk({
      repository: facade.getHcmRepositoryDiagnostics(),
      knowledgeItems: await facade.listKnowledgeItems({
        cpsId: searchParams.get('cpsId'),
        source: searchParams.get('source'),
        limit: searchParams.get('limit'),
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request) {
  try {
    const body = await readJsonBody(request);
    const facade = getHcmFacade();
    const result = await facade.registerKnowledgeItem(body);
    return jsonOk({
      ...result,
      persisted: true,
      repository: facade.getHcmRepositoryDiagnostics(),
    }, result.reused ? 200 : 201);
  } catch (error) {
    return jsonError(error);
  }
}
