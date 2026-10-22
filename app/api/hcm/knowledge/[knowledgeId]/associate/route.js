import { associateKnowledgeItem } from '../../../../../../services/memory/cognitiveEpisodicMemoryService.js';
import { jsonError, jsonOk, readJsonBody } from '../../../_response.js';

export async function POST(request, { params }) {
  try {
    const { knowledgeId } = await params;
    const body = await readJsonBody(request);
    const result = associateKnowledgeItem(knowledgeId, body);
    return jsonOk(result, result.reused ? 200 : 201);
  } catch (error) {
    return jsonError(error);
  }
}
