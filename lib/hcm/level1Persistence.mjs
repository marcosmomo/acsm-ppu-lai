import { buildInterpretationSignature } from '../ai/interpretationRequest.mjs';

const semanticLevel1Knowledge = (knowledge = {}) => ({
  oee: knowledge.oee,
  availability: knowledge.availability,
  performance: knowledge.performance,
  quality: knowledge.quality,
  riskLevel: knowledge.riskLevel,
  confidence: knowledge.confidence,
  dominantLoss: knowledge.dominantLoss,
  learningPattern: knowledge.learningPattern,
  recommendation: knowledge.recommendation,
  forecastOEE: knowledge.forecastOEE,
});

export const buildLevel1PersistenceSignature = ({ cpsId, knowledge } = {}) =>
  buildInterpretationSignature({
    level: 'level1',
    contextType: 'hcm-persistence',
    language: 'data',
    outputType: 'snapshot',
    knowledgePackage: { cpsId, knowledge: semanticLevel1Knowledge(knowledge) },
  });

