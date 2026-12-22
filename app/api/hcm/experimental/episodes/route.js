import { listExperimentalEpisodes } from '../../../../../services/memory/experimentalCognitiveMemoryService.mjs';
import { jsonError, jsonOk } from '../../_response.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return jsonOk({ episodes: listExperimentalEpisodes({ limit: searchParams.get('limit'), status: searchParams.get('status') }) });
  } catch (error) { return jsonError(error); }
}
