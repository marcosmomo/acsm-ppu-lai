import path from 'node:path';
import { NextResponse } from 'next/server';

import { createOperationalEvolutionReadService } from '../../../../lib/evolution/operationalEvolutionReadService.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const params = request.nextUrl.searchParams;
  const service = createOperationalEvolutionReadService({
    governanceStorePath: process.env.GOVERNANCE_STORE_PATH || path.join(process.cwd(), 'data', 'governance-store.json'),
    evolutionStorePath: process.env.ACSM_EVOLUTION_STORE_PATH || null,
  });
  const projection = await service.query({
    cpsId: params.get('cpsId'),
    plugCycleId: params.get('plugCycleId'),
    profileId: params.get('profileId'),
    plugEventId: params.get('plugEventId'),
    evolutionEventId: params.get('evolutionEventId'),
  });
  return NextResponse.json(projection, { headers: { 'Cache-Control': 'no-store' } });
}
