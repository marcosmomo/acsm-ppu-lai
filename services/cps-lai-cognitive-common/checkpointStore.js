import { createHash } from 'node:crypto';

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export const buildIsolatedCheckpointEnvelope = ({ profile, modelState, savedAt = new Date().toISOString() }) => {
  if (!profile?.cpsId || !profile?.checkpointPath || !modelState) throw new Error('A cognitive profile and model state are required.');
  const body = {
    format: 'ACSM_REUSABLE_COGNITIVE_CHECKPOINT_V1', profileVersion: profile.profileVersion,
    cpsId: profile.cpsId, knowledgeNamespace: profile.knowledgeNamespace,
    checkpointPath: profile.checkpointPath, savedAt, modelState: structuredClone(modelState),
  };
  return Object.freeze({ ...body, checksum: digest(body) });
};

export const validateIsolatedCheckpointEnvelope = (envelope, profile) => {
  if (!envelope || !profile || envelope.cpsId !== profile.cpsId || envelope.checkpointPath !== profile.checkpointPath) return false;
  const { checksum, ...body } = envelope;
  return envelope.format === 'ACSM_REUSABLE_COGNITIVE_CHECKPOINT_V1' &&
    envelope.knowledgeNamespace === profile.knowledgeNamespace &&
    Number.isFinite(Date.parse(envelope.savedAt)) && checksum === digest(body);
};

