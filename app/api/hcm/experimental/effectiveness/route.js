import { listExperimentalEffectiveness } from '../../../../../services/memory/experimentalCognitiveMemoryService.mjs';
import { jsonError, jsonOk } from '../../_response.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return jsonOk({ effectiveness: listExperimentalEffectiveness({ limit: searchParams.get('limit') }) });
  } catch (error) { return jsonError(error); }
}
