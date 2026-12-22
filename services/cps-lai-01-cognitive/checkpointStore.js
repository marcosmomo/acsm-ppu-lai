import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';

export const CHECKPOINT_FORMAT = 'CPSLAI1_PHYSICAL_LEARNING_CHECKPOINT_V1';

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function buildCheckpointEnvelope(modelState, savedAt = new Date().toISOString()) {
  const body = {
    format: CHECKPOINT_FORMAT,
    cpsId: 'cpslai1',
    modelId: 'cpslai1-physical-learning-v1',
    learningMethod: 'INCREMENTAL_QUALIFIED_PHYSICAL_STATISTICS_V1',
    savedAt,
    modelState,
  };
  return { ...body, checksum: digest(body) };
}

export function validateCheckpointEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return false;
  const { checksum, ...body } = envelope;
  return envelope.format === CHECKPOINT_FORMAT &&
    envelope.cpsId === 'cpslai1' &&
    envelope.modelId === 'cpslai1-physical-learning-v1' &&
    envelope.learningMethod === 'INCREMENTAL_QUALIFIED_PHYSICAL_STATISTICS_V1' &&
    typeof envelope.savedAt === 'string' && Number.isFinite(Date.parse(envelope.savedAt)) &&
    typeof checksum === 'string' && checksum === digest(body) &&
    envelope.modelState && typeof envelope.modelState === 'object' &&
    Array.isArray(envelope.modelState.records);
}

export async function readPhysicalLearningCheckpoint(filePath) {
  try {
    const text = await readFile(filePath, 'utf8');
    const checkpoint = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!validateCheckpointEnvelope(checkpoint)) {
      return { status: 'invalid', checkpoint: null, error: 'Checkpoint schema or checksum is invalid.' };
    }
    return { status: 'valid', checkpoint, error: null };
  } catch (error) {
    if (error?.code === 'ENOENT') return { status: 'missing', checkpoint: null, error: null };
    return { status: 'invalid', checkpoint: null, error: error.message };
  }
}

export async function writePhysicalLearningCheckpoint(filePath, modelState, { now = () => new Date().toISOString() } = {}) {
  const directory = path.dirname(filePath);
  await mkdir(directory, { recursive: true });
  const checkpoint = buildCheckpointEnvelope(modelState, now());
  const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  let handle;
  try {
    handle = await open(temporaryPath, 'wx');
    await handle.writeFile(`${JSON.stringify(checkpoint)}\n`, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporaryPath, filePath);
    let directoryHandle;
    try {
      directoryHandle = await open(directory, 'r');
      await directoryHandle.sync();
    } catch {
      // Some filesystems (notably Windows) do not support fsync on directories.
    } finally {
      await directoryHandle?.close().catch(() => {});
    }
    return checkpoint;
  } catch (error) {
    await handle?.close().catch(() => {});
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}
