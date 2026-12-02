import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serviceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_N1_CAPTURE_PATH = resolve(serviceRoot, 'input', 'n1-cognitive.json');

const captureError = (code, message) => Object.assign(new Error(message), { code });
const sensitiveKey = /authorization|access[_-]?token|refresh[_-]?token|secret|api[_-]?key|credential/i;
const sensitiveValue = (value, knownSecrets) => {
  if (knownSecrets.some((secret) => secret && value.includes(secret))) return true;
  return /\bBearer\s+[A-Za-z0-9._~+/=-]+|\bdsp_m2m_[A-Za-z0-9]+|\b(?:api[_-]?key|secret|token)\s*[:=]\s*\S+/i.test(value);
};

function containsSensitiveMaterial(value, knownSecrets, seen = new Set()) {
  if (typeof value === 'string') return sensitiveValue(value, knownSecrets);
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  return Object.entries(value).some(([key, child]) => sensitiveKey.test(key) || containsSensitiveMaterial(child, knownSecrets, seen));
}

export async function assertN1CaptureTargetAvailable({ targetPath = DEFAULT_N1_CAPTURE_PATH } = {}) {
  try {
    await access(targetPath);
    throw captureError('CAPTURE_FILE_EXISTS', 'An N1 capture already exists; it will not be overwritten.');
  } catch (error) {
    if (error.code === 'CAPTURE_FILE_EXISTS') throw error;
    if (error.code !== 'ENOENT') throw captureError('CAPTURE_TARGET_UNAVAILABLE', 'The N1 capture target is unavailable.');
  }
}

export async function saveCognitiveCapture(payload, source, {
  targetPath = DEFAULT_N1_CAPTURE_PATH,
  sensitiveValues = [],
  now = Date.now,
} = {}) {
  const expectedSource = source?.provider === 'cpslai2' && source?.consumer === 'cpslai3' &&
    source?.resourceId === 'cognitive' && typeof source?.assetId === 'string' && source.assetId &&
    typeof source?.contractRef === 'string' && source.contractRef;
  if (!expectedSource) throw captureError('CAPTURE_SOURCE_INVALID', 'Capture source does not match the authorized cognitive flow.');
  if (containsSensitiveMaterial(payload, sensitiveValues.filter((value) => typeof value === 'string' && value))) {
    throw captureError('CAPTURE_CONTAINS_SENSITIVE_DATA', 'The cognitive response contains credential-like material and was not saved.');
  }

  const document = {
    source: {
      provider: source.provider,
      consumer: source.consumer,
      resourceId: source.resourceId,
      assetId: source.assetId,
      contractRef: source.contractRef,
    },
    capturedAt: new Date(now()).toISOString(),
    payload,
  };
  let serialized;
  try { serialized = `${JSON.stringify(document, null, 2)}\n`; }
  catch { throw captureError('CAPTURE_PAYLOAD_INVALID', 'The cognitive response could not be safely serialized.'); }

  try {
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, serialized, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code === 'EEXIST') throw captureError('CAPTURE_FILE_EXISTS', 'An N1 capture already exists; it will not be overwritten.');
    throw captureError('CAPTURE_WRITE_FAILED', 'The N1 capture could not be written locally.');
  }
  return { saved: true };
}
