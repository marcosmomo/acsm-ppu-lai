import { NextResponse } from 'next/server';
import { resolveCognitiveHcmIngestionOwner } from '../../../../lib/acsm/cognitiveHcmIngestionOwner.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(
      {
        ok: true,
        cognitiveHcmIngestionOwner: resolveCognitiveHcmIngestionOwner(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || 'Invalid cognitive ingestion configuration.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
