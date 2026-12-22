import { listExperimentalKnowledge } from '../../../../../services/memory/experimentalCognitiveMemoryService.mjs';
import { jsonError, jsonOk } from '../../_response.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return jsonOk({ knowledgeItems: listExperimentalKnowledge({ limit: searchParams.get('limit'), cpsId: searchParams.get('cpsId') }) });
  } catch (error) { return jsonError(error); }
}
