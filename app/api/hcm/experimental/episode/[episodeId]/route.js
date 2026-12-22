import { getExperimentalEpisode } from '../../../../../../services/memory/experimentalCognitiveMemoryService.mjs';
import { jsonError, jsonOk } from '../../../_response.js';

export async function GET(_request, { params }) {
  try {
    const { episodeId } = await params;
    const episode = getExperimentalEpisode(episodeId);
    if (!episode) throw Object.assign(new Error('Experimental HCM episode not found.'), { status: 404 });
    return jsonOk({ episode });
  } catch (error) { return jsonError(error); }
}
