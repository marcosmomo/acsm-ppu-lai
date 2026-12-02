import { getHcmFacade } from '../../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk } from '../../_response.js';

export async function GET(_request, { params }) {
  try {
    const { episodeId } = await params;
    const episode = await getHcmFacade().getEpisode(episodeId);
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
