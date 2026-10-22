import { getEpisode } from '../../../../../services/memory/cognitiveEpisodicMemoryService.js';
import { jsonError, jsonOk } from '../../_response.js';

export async function GET(_request, { params }) {
  try {
    const { episodeId } = await params;
    const episode = getEpisode(episodeId);
    if (!episode) {
      const error = new Error('HCM episode not found.');
      error.status = 404;
      throw error;
    }
    return jsonOk({ episode });
  } catch (error) {
    return jsonError(error);
  }
}
