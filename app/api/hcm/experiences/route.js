import { retrieveLevel1Experiences } from '../../../../services/memory/cognitiveEpisodicMemoryService.js';
import { jsonError, jsonOk } from '../_response.js';

const hasCurrentContext = (context) =>
  Boolean(
    context.operationalState ||
    context.dominantLoss ||
    context.oee !== undefined ||
    context.trend ||
    context.learningPattern
  );

const optionalNumber = (value, name) => {
  if (value === null || value === '') return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) {
    const error = new Error(`${name} must be a finite number.`);
    error.status = 400;
    throw error;
  }
  return number;
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cpsId = searchParams.get('cpsId');
    if (!cpsId) {
      const error = new Error('cpsId is required for HCM Experience Retrieval.');
      error.status = 400;
      throw error;
    }
    const before = searchParams.get('before') || new Date().toISOString();
    if (Number.isNaN(Date.parse(before))) {
      const error = new Error('before must be a valid timestamp.');
      error.status = 400;
      throw error;
    }
    const currentContext = {
      cpsId,
      operationalState: searchParams.get('operationalState') || undefined,
      dominantLoss: searchParams.get('dominantLoss') || undefined,
      oee: optionalNumber(searchParams.get('oee'), 'oee'),
      trend: searchParams.get('trend') || undefined,
      learningPattern: searchParams.get('learningPattern') || undefined,
    };
    const experiences = retrieveLevel1Experiences({
      currentContext,
      currentEpisodeId: searchParams.get('currentEpisodeId'),
      before,
      limit: optionalNumber(searchParams.get('limit'), 'limit'),
    });
    return jsonOk({
      retrieval: {
        mode: 'read_only',
        cpsId,
        before,
        count: experiences.length,
        currentContextAvailable: hasCurrentContext(currentContext),
        originalRecommendationPreserved: true,
      },
      experiences,
    });
  } catch (error) {
    return jsonError(error);
  }
}
