export const COGNITIVE_HCM_INGESTION_OWNERS = Object.freeze({
  FRONTEND: 'frontend',
  BACKEND: 'backend',
});

export const resolveCognitiveHcmIngestionOwner = (env = process.env) => {
  const owner = String(
    env?.ACSM_COGNITIVE_HCM_INGESTION_OWNER || COGNITIVE_HCM_INGESTION_OWNERS.FRONTEND
  ).trim().toLowerCase();

  if (!Object.values(COGNITIVE_HCM_INGESTION_OWNERS).includes(owner)) {
    throw new Error(
      'ACSM_COGNITIVE_HCM_INGESTION_OWNER must be either frontend or backend.'
    );
  }

  return owner;
};

export const dispatchFrontendCognitiveKnowledgeRegistration = ({
  owner,
  registerKnowledge,
  payload,
}) => {
  if (owner !== COGNITIVE_HCM_INGESTION_OWNERS.FRONTEND) {
    return { dispatched: false, result: undefined };
  }

  return { dispatched: true, result: registerKnowledge(payload) };
};
