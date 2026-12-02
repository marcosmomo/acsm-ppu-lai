import { getHcmFacade } from '../../../../../lib/acsm/hcmFacade.mjs';
import { jsonError, jsonOk } from '../../_response';

export async function GET() {
  try {
    return jsonOk({ episodes: await getHcmFacade().listEpisodes({ status: 'open' }) });
  } catch (error) {
    return jsonError(error);
  }
}
