import { NextResponse } from 'next/server';
import { buildExecutionPpuEvent } from '../../../../lib/acsm/ppuEventBuilder.mjs';
import { sanitizeOutboxError } from '../../../../lib/acsm/ppuOutbox.mjs';
import { publishPendingPpuEventsWithLocalClient } from '../../../../lib/acsm/ppuMqttPublisher.mjs';
import { enqueuePpuOutboxEvent, ppuOutboxRepository } from '../../../../services/governance/governanceStore.js';

export async function POST(request) {
  try {
    const event = buildExecutionPpuEvent(await request.json());
    const queued = enqueuePpuOutboxEvent(event);
    let publication = null;
    try {
      publication = await publishPendingPpuEventsWithLocalClient({ repository: ppuOutboxRepository });
    } catch (error) {
      publication = { published: false, error: sanitizeOutboxError(error) };
    }
    return NextResponse.json({ ok: true, event, queued, publication });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || 'Invalid PPU event.', details: error?.details || null },
      { status: 400 }
    );
  }
}
