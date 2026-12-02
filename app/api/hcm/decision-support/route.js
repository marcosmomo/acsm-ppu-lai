import { buildDecisionSupportRecommendations } from '../../../../lib/hcm/decisionSupportRecommendations.mjs';
import { buildExperienceAwareRecommendation } from '../../../../lib/hcm/experienceAwareRecommendation.mjs';
import { qualifyHistoricalEvidence } from '../../../../lib/hcm/historicalEvidenceQualification.mjs';
import { getHcmFacade } from '../../../../lib/acsm/hcmFacade.mjs';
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
const parseJson = (value, fallback = null) => {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch { return value; }
};

const qualificationFor = async (experience, currentContext) => {
  const facade = getHcmFacade();
  const [episode, knowledgeItem] = await Promise.all([
    facade.getEpisode(experience.episodeId),
    facade.getKnowledgeItemById(experience.knowledgeId),
  ]);
  const feedbackEvidence = episode?.events?.find((item) => item.eventType === 'feedback') ?? null;
  const executionEvent = episode?.events?.find((item) => item.eventType === 'execution') ?? null;
  const executionEvidence = executionEvent?.content ?? executionEvent ?? null;
  const effectivenessEvidence = episode?.effectiveness?.[0] ?? experience.effectiveness ?? null;
  return qualifyHistoricalEvidence({
    experience,
    episode,
    knowledgeItem,
    currentContext,
    decisionEvidence: episode?.decisions?.[0] ?? experience.humanDecision ?? null,
    executionEvidence,
    feedbackEvidence,
    effectivenessEvidence,
    metricProvenance: effectivenessEvidence?.metricProvenance,
    evaluationWindows: effectivenessEvidence?.evaluationWindows,
    confounderAssessment: effectivenessEvidence?.confounderAssessment,
  });
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const cpsId = searchParams.get('cpsId');
    if (!cpsId) {
      const error = new Error('cpsId is required for Decision Support Recommendations.');
      error.status = 400;
      throw error;
    }
    const before = searchParams.get('before') || new Date().toISOString();
    if (Number.isNaN(Date.parse(before))) {
      const error = new Error('before must be a valid timestamp.');
      error.status = 400;
      throw error;
    }
    const currentContextAvailable = searchParams.get('currentContextAvailable') === 'true';
    const currentContext = {
      cpsId,
      operationalState: currentContextAvailable ? searchParams.get('operationalState') || undefined : undefined,
      dominantLoss: currentContextAvailable ? searchParams.get('dominantLoss') || undefined : undefined,
      oee: currentContextAvailable ? optionalNumber(searchParams.get('oee'), 'oee') : undefined,
      trend: currentContextAvailable ? searchParams.get('trend') || undefined : undefined,
      learningPattern: currentContextAvailable ? searchParams.get('learningPattern') || undefined : undefined,
    };
    const experiences = await getHcmFacade().retrieveLevel1Experiences({
      currentContext,
      currentEpisodeId: searchParams.get('currentEpisodeId'),
      before,
      limit: optionalNumber(searchParams.get('limit'), 'limit') ?? 3,
    });
    const originalRecommendation = parseJson(searchParams.get('originalRecommendation'));
    const experienceAwareRecommendation = buildExperienceAwareRecommendation({
      cpsId, currentContext, originalRecommendation, experiences,
    });
    const qualifications = await Promise.all(experiences.map((experience) => qualificationFor(experience, currentContext)));
    const decisionSupport = buildDecisionSupportRecommendations({
      cpsId,
      originalRecommendation,
      originalTimestamp: searchParams.get('originalTimestamp'),
      cognitiveAlternatives: parseJson(searchParams.get('cognitiveAlternatives'), []),
      experiences,
      qualifications,
      experienceAwareRecommendation,
      currentContextAvailable,
    });
    return jsonOk({ mode: 'read_only', decisionSupport });
  } catch (error) {
    return jsonError(error);
  }
}
