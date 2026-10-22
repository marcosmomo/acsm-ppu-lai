import { buildExperienceAwareRecommendation } from '../../../../lib/hcm/experienceAwareRecommendation.mjs';
import { retrieveLevel1Experiences } from '../../../../services/memory/cognitiveEpisodicMemoryService.js';
import { jsonError, jsonOk } from '../_response.js';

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

const parseRecommendation = (value) => {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cpsId = searchParams.get('cpsId');
    if (!cpsId) {
      const error = new Error('cpsId is required for Experience-Aware Recommendation.');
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
    const experienceAwareRecommendation = buildExperienceAwareRecommendation({
      cpsId,
      currentContext,
      originalRecommendation: parseRecommendation(searchParams.get('originalRecommendation')),
      experiences,
    });
    return jsonOk({
      mode: 'read_only',
      experienceAwareRecommendation,
    });
  } catch (error) {
    return jsonError(error);
  }
}
