import { getHcmFacade } from '../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk } from '../_response';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    return jsonOk({ episodes: await getHcmFacade().listEpisodes({ limit: searchParams.get('limit') }) });
  } catch (error) {
    return jsonError(error);
  }
}
