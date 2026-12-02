import path from 'node:path';
import { NextResponse } from 'next/server';

import { createEvolutionReconfirmationStore, assessEvolutionReconfirmationDemoAccess } from '../../../../../lib/evolution/evolutionReconfirmationStore.mjs';
import { createOperationalEvolutionReadService } from '../../../../../lib/evolution/operationalEvolutionReadService.mjs';

export const dynamic = 'force-dynamic';

const response = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null;

function access(request, write = false) {
  return assessEvolutionReconfirmationDemoAccess({
    enabled: process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED,
    nodeEnv: process.env.NODE_ENV,
    requestUrl: request.url,
    origin: request.headers.get('origin'),
    write,
  });
}

function configuration() {
  const reconfirmationPath = text(process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_STORE_PATH);
  const evolutionPath = text(process.env.ACSM_EVOLUTION_STORE_PATH);
  const governancePath = path.resolve(process.env.GOVERNANCE_STORE_PATH || path.join(process.cwd(), 'data', 'governance-store.json'));
  if (!reconfirmationPath || !path.isAbsolute(reconfirmationPath)) return { error: 'DEMO_STORE_PATH_NOT_CONFIGURED' };
  const resolvedReconfirmationPath = path.resolve(reconfirmationPath);
  if (resolvedReconfirmationPath === governancePath ||
      (evolutionPath && resolvedReconfirmationPath === path.resolve(evolutionPath))) return { error: 'DEMO_STORE_MUST_BE_SEPARATE' };
  const identityReader = createOperationalEvolutionReadService({
    governanceStorePath: governancePath,
    evolutionStorePath: evolutionPath,
  });
  const store = createEvolutionReconfirmationStore({
    filePath: resolvedReconfirmationPath,
    demoMode: true,
    resolveVerifiedObservation: (identity) => identityReader.query(identity),
  });
  return { identityReader, store };
}

function exactIdentity(value = {}) {
  return {
    cpsId: text(value.cpsId),
    plugCycleId: text(value.plugCycleId),
    profileId: text(value.profileId),
    plugEventId: text(value.plugEventId),
    evolutionEventId: text(value.evolutionEventId),
  };
}

export async function GET(request) {
  const gate = access(request);
  if (!gate.allowed) return response({ status: gate.status, code: gate.code, records: [] });
  const params = request.nextUrl.searchParams;
  const identity = exactIdentity(Object.fromEntries(params.entries()));
  const aasDocumentHash = text(params.get('aasDocumentHash'));
  if (Object.values(identity).some((value) => !value) || !aasDocumentHash) {
    return response({ status: 'UNAVAILABLE', code: 'EXACT_OBSERVATION_IDENTITY_REQUIRED', records: [] }, 400);
  }
  const configured = configuration();
  if (configured.error) return response({ status: 'DISABLED', code: configured.error, records: [] });
  const projection = await configured.identityReader.query(identity);
  if (projection.correlationStatus !== 'CORRELATED' || projection.bindingStatus !== 'BOUND' ||
      projection.evolution?.evolutionEventId !== identity.evolutionEventId ||
      projection.evolution?.aasReference?.contentHash?.toLowerCase() !== aasDocumentHash.toLowerCase()) {
    return response({ status: 'CONFLICT', code: 'EVOLUTION_OBSERVATION_NOT_VERIFIED', records: [] }, 409);
  }
  try {
    return response({ demoAccessStatus: 'DEMO_ENABLED', ...await configured.store.history({
      ...identity, originatingPlugEventId: identity.plugEventId, aasDocumentHash,
    }) });
  } catch (error) {
    return response({ status: 'CONFLICT', code: error?.code || 'RECONFIRMATION_HISTORY_UNAVAILABLE', records: [] }, 409);
  }
}

export async function POST(request) {
  const gate = access(request, true);
  if (!gate.allowed) return response({ status: gate.status, code: gate.code }, gate.status === 'DISABLED' ? 404 : 403);
  let body;
  try { body = await request.json(); }
  catch { return response({ status: 'INVALID', code: 'JSON_BODY_REQUIRED' }, 400); }
  if (body?.author != null || body?.authorization != null || body?.authenticatedIdentity != null) {
    return response({ status: 'FORBIDDEN', code: 'DEMO_IDENTITY_IS_SERVER_FIXED_AND_UNAUTHENTICATED' }, 400);
  }
  const identity = exactIdentity(body);
  const aasDocumentHash = text(body?.aasDocumentHash)?.toLowerCase();
  if (Object.values(identity).some((value) => !value) || !aasDocumentHash || !text(body?.idempotencyKey)) {
    return response({ status: 'INVALID', code: 'EXACT_OBSERVATION_IDENTITY_AND_IDEMPOTENCY_REQUIRED' }, 400);
  }
  const configured = configuration();
  if (configured.error) return response({ status: 'DISABLED', code: configured.error }, 404);
  const projection = await configured.identityReader.query(identity);
  if (projection.correlationStatus !== 'CORRELATED' || projection.bindingStatus !== 'BOUND' ||
      projection.evolution?.evolutionEventId !== identity.evolutionEventId ||
      projection.evolution?.aasReference?.contentHash?.toLowerCase() !== aasDocumentHash) {
    return response({ status: 'CONFLICT', code: 'EVOLUTION_OBSERVATION_NOT_VERIFIED' }, 409);
  }
  try {
    const result = await configured.store.record({
      ...identity,
      originatingPlugEventId: identity.plugEventId,
      aasDocumentHash,
      idempotencyKey: text(body.idempotencyKey),
      decision: body.decision,
      note: body.note,
      provenance: { source: 'LOCAL_DEMO_UI', reference: 'CPS_FUNCTIONALITY_EVOLUTION_PANEL' },
    });
    return response({ status: 'RECORDED', identityKind: 'DEMO_FIXED_UNAUTHENTICATED', ...result }, result.duplicate ? 200 : 201);
  } catch (error) {
    const conflict = /CONFLICT|NOT_VERIFIED|IDENTITY/.test(String(error?.code || ''));
    return response({ status: conflict ? 'CONFLICT' : 'INVALID', code: error?.code || 'RECONFIRMATION_FAILED' }, conflict ? 409 : 400);
  }
}
