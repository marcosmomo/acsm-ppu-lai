import { integrateExperimentalCognitiveEpisodes } from '../../../../../services/memory/experimentalCognitiveMemoryService.mjs';
import { jsonError, jsonOk } from '../../_response.js';

export async function POST() {
  try {
    return jsonOk(await integrateExperimentalCognitiveEpisodes(), 201);
  } catch (error) {
    return jsonError(error);
  }
}
