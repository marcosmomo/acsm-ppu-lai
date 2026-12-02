import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CPSLAI2_OFFICIAL_AAS_REFERENCE } from '../../../lib/evolution/officialAasCatalog.mjs';
import { createMissingCaptureReport, evaluateFederatedCognitiveInput } from './cognitive-integration.mjs';

const serviceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const inputPath = resolve(serviceRoot, 'input', 'n1-cognitive.json');
const evidenceDir = resolve(serviceRoot, 'evidence');
await mkdir(evidenceDir, { recursive: true });

async function matchingN1Evidence(source) {
  const candidates = [];
  for (const name of await readdir(evidenceDir)) {
    if (!/^n1-[0-9a-f-]+\.json$/i.test(name)) continue;
    try {
      const item = JSON.parse(await readFile(resolve(evidenceDir, name), 'utf8'));
      if (item.outcome === 'success' && item.captureStatus === 'saved' && item.deliveredToSidecar === true &&
          item.readHttpStatus === 200 && item.consumer === source.consumer && item.provider === source.provider &&
          item.resourceId === source.resourceId && item.assetId === source.assetId && item.contractRef === source.contractRef) {
        candidates.push(item);
      }
    } catch { /* Ignore unrelated or malformed evidence; exact match remains mandatory. */ }
  }
  if (candidates.length !== 1) {
    const error = new Error('Capture must match exactly one successful N1 evidence record.');
    error.code = 'N1_EVIDENCE_NOT_UNIQUE';
    throw error;
  }
  return candidates[0];
}

async function officialStationEvidence(provider) {
  const aasPath = resolve(serviceRoot, '..', '..', 'cps-defs', CPSLAI2_OFFICIAL_AAS_REFERENCE.locator);
  const bytes = await readFile(aasPath);
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  if (contentHash !== CPSLAI2_OFFICIAL_AAS_REFERENCE.contentHash) {
    const error = new Error('Official provider AAS hash does not match the authorized catalog.');
    error.code = 'OFFICIAL_AAS_HASH_MISMATCH';
    throw error;
  }
  const document = JSON.parse(bytes.toString('utf8'));
  const shell = document.assetAdministrationShells?.find((item) => item.id === CPSLAI2_OFFICIAL_AAS_REFERENCE.aasId);
  const specificCpsId = shell?.assetInformation?.specificAssetIds?.find((item) => item.name === 'cpsId')?.value;
  const declaredStation = shell?.assetInformation?.specificAssetIds?.find((item) => item.name === 'assetType')?.value;
  const stationSubmodel = document.submodels?.find((item) => item.idShort === 'DigitalNameplate');
  const station = stationSubmodel?.submodelElements?.find((item) => item.idShort === 'Station')?.value;
  if (provider !== CPSLAI2_OFFICIAL_AAS_REFERENCE.cpsId || specificCpsId !== provider ||
      shell?.assetInformation?.globalAssetId !== CPSLAI2_OFFICIAL_AAS_REFERENCE.assetId ||
      declaredStation !== 'Joining Station' || station !== declaredStation) {
    const error = new Error('Official AAS does not establish the expected cpslai2 station identity.');
    error.code = 'OFFICIAL_AAS_IDENTITY_MISMATCH';
    throw error;
  }
  return {
    provider,
    cpsId: specificCpsId,
    station,
    referenceId: CPSLAI2_OFFICIAL_AAS_REFERENCE.referenceId,
    contentHash,
    aasId: shell.id,
    globalAssetId: shell.assetInformation.globalAssetId,
  };
}

let report;
try {
  const capture = JSON.parse(await readFile(inputPath, 'utf8'));
  const n1Evidence = await matchingN1Evidence(capture.source || {});
  const stationEvidence = await officialStationEvidence(capture.source?.provider);
  ({ report } = evaluateFederatedCognitiveInput(capture, {
    localContext: capture.localContext || null,
    n1Evidence,
    stationEvidence,
  }));
  report.origin.captureCapturedAt = capture.capturedAt || null;
  report.outcome = 'EVALUATED';
} catch (error) {
  report = error?.code === 'ENOENT' ? createMissingCaptureReport() : createMissingCaptureReport();
  if (error?.code !== 'ENOENT') {
    report.outcome = 'BLOCKED_INPUT';
    report.limitations = [`INPUT_VALIDATION_FAILED: ${error?.code || 'INVALID_CAPTURE'}.`];
  }
}

const output = resolve(evidenceDir, `n2-${report.executionId}.json`);
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
console.log(JSON.stringify({ outcome: report.outcome, executionId: report.executionId, recordsExamined: report.recordsExamined, evidenceFile: output }));
if (report.outcome !== 'EVALUATED') process.exitCode = 1;
