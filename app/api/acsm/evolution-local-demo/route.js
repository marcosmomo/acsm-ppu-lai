import path from 'node:path';
import { NextResponse } from 'next/server';

import { assessLocalEvolutionDemoAccess, createLocalEvolutionDemo } from '../../../../lib/evolution/localEvolutionDemo.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body, status = 200) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

function access(request, write = false) {
  return assessLocalEvolutionDemoAccess({
    enabled: process.env.ACSM_EVOLUTION_LOCAL_DEMO_ENABLED,
    nodeEnv: process.env.NODE_ENV,
    observerEnabled: process.env.ACSM_EVOLUTION_OBSERVER_ENABLED,
    requestUrl: request.url,
    origin: request.headers.get('origin'),
    write,
  });
}

function demo() {
  const rootDir = process.env.ACSM_EVOLUTION_LOCAL_DEMO_DIR || path.join(process.cwd(), 'data', 'evolution-local-demo');
  return createLocalEvolutionDemo({ rootDir: path.resolve(rootDir) });
}

export async function GET(request) {
  const gate = access(request);
  if (!gate.allowed) return json({ status: gate.code, demoEnabled: false }, gate.status);
  try {
    const cpsId = request.nextUrl.searchParams.get('cpsId');
    if (!cpsId) return json({ status: 'DEMO_ENABLED', demoEnabled: true, cpsIds: ['cpslai1', 'cpslai2', 'cpslai3'] });
    return json({ status: 'DEMO_ENABLED', ...(await demo().history(cpsId)) });
  } catch (error) {
    return json({ status: 'ERROR', code: error?.code || 'LOCAL_EVOLUTION_DEMO_FAILED' }, error?.status || 400);
  }
}

export async function POST(request) {
  const gate = access(request, true);
  if (!gate.allowed) return json({ status: gate.code, demoEnabled: false }, gate.status);
  let body;
  try { body = await request.json(); }
  catch { return json({ status: 'INVALID', code: 'JSON_BODY_REQUIRED' }, 400); }
  try {
    if (body?.action === 'confirm-evolution') {
      const result = await demo().reconfirm({ cpsId: body?.cpsId, evolutionEventId: body?.evolutionEventId,
        decision: body?.decision, note: body?.note });
      return json({ status: 'RECORDED', ...result }, result.duplicate ? 200 : 201);
    }
    return json({ status: 'RECORDED', ...(await demo().act({ cpsId: body?.cpsId, action: body?.action })) }, 201);
  } catch (error) {
    const status = error?.status || (/CONFLICT/.test(String(error?.code || '')) ? 409 : 400);
    return json({ status: status === 409 ? 'CONFLICT' : 'ERROR', code: error?.code || 'LOCAL_EVOLUTION_DEMO_FAILED' }, status);
  }
}
