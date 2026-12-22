import { NextResponse } from 'next/server';
import { getPlugState } from '../../../../../lib/acsm/plugStore.mjs';
import { buildExecutionPpuEvent } from '../../../../../lib/acsm/ppuEventBuilder.mjs';
import {
  isPpuMqttPublishingEnabled,
  publishPendingPpuEventsWithLocalClient,
} from '../../../../../lib/acsm/ppuMqttPublisher.mjs';
import { evaluateActiveLifecyclePlayGate } from '../../../../../lib/governance/playGateService.mjs';
import {
  enqueuePpuOutboxEvent,
  getActiveGovernanceProfile,
  ppuOutboxRepository,
} from '../../../../../services/governance/governanceStore.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const normalizeId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');
const isSameOrigin = (request) => {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!host) return false;
  let hostname;
  try { hostname = new URL(`http://${host}`).hostname.toLowerCase(); } catch { return false; }
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname)) return false;
  if (!origin) return request.headers.get('sec-fetch-site') === 'same-origin';
  try { return new URL(origin).host.toLowerCase() === host.toLowerCase(); } catch { return false; }
};

export async function POST(request) {
  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json({ ok: false, reason: 'SAME_ORIGIN_REQUIRED' }, { status: 403 });
    }
    const body = await request.json();
    const cpsId = normalizeId(body?.cpsId);
    if (!['cpslai1', 'cpslai2', 'cpslai3'].includes(cpsId)) {
      return NextResponse.json({ ok: false, reason: 'CPS_NOT_MANAGED' }, { status: 400 });
    }

    const profile = getActiveGovernanceProfile(cpsId);
    const expected = {
      profileId: body?.profileId,
      plugCycleId: body?.plugCycleId,
      plugEventId: body?.plugEventId,
    };
    if (profile?.status === 'APPROVED' &&
        profile.profileId === expected.profileId &&
        profile.plugCycleId === expected.plugCycleId &&
        profile.plugEventId === expected.plugEventId) {
      const state = getPlugState();
      const current = state.assets?.find((asset) => normalizeId(asset?.cps?.cpsId || asset?.cps?.id) === cpsId);
      if (current?.cps?.lifecyclePhase === 'play' && current?.cps?.playAuthorization?.transitionConfirmed === true) {
        return NextResponse.json({
          ok: true,
          idempotent: true,
          cpsId,
          lifecyclePhase: 'play',
          playAuthorization: current.cps.playAuthorization,
          state,
        }, { headers: { 'Cache-Control': 'no-store' } });
      }
    }

    const gate = evaluateActiveLifecyclePlayGate({
      cpsId,
      expected,
      getActiveGovernanceProfile,
      getPlugState,
    });
    if (!gate.ok) {
      return NextResponse.json({ ok: false, ...gate }, {
        status: gate.status || 409,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const occurredAt = new Date().toISOString();
    const transitionId = `play:${cpsId}:${profile.plugCycleId}`;
    const event = buildExecutionPpuEvent({
      cpsId,
      operation: 'PLAY',
      result: 'COMPLETED',
      transitionId,
      correlationId: profile.plugCycleId,
      previousState: 'plug',
      newState: 'play',
      occurredAt,
      actor: { id: 'acsm1', type: 'SYSTEM' },
      source: 'ACSM_AUTHORIZED_PPU_TRANSITION',
      evidence: {
        profileId: profile.profileId,
        plugCycleId: profile.plugCycleId,
        plugEventId: profile.plugEventId,
        governanceStatus: 'APPROVED',
        transitionConfirmed: true,
      },
    });
    const queued = enqueuePpuOutboxEvent(event);

    let publication = { enabled: false, attempted: 0, published: 0, failed: 0 };
    if (isPpuMqttPublishingEnabled()) {
      try {
        publication = await publishPendingPpuEventsWithLocalClient({
          repository: ppuOutboxRepository,
          eventFilter: (entry) => entry?.payload?.eventId === event.eventId,
        });
      } catch (error) {
        publication = { enabled: true, attempted: 1, published: 0, failed: 1, error: error?.code || 'PPU_PUBLICATION_FAILED' };
      }
    }

    const state = getPlugState();
    const current = state.assets?.find((asset) => normalizeId(asset?.cps?.cpsId || asset?.cps?.id) === cpsId);
    if (current?.cps?.lifecyclePhase !== 'play' || current?.cps?.playAuthorization?.transitionConfirmed !== true) {
      return NextResponse.json({ ok: false, reason: 'PLAY_TRANSITION_NOT_PERSISTED' }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      idempotent: queued.duplicate === true,
      cpsId,
      lifecyclePhase: 'play',
      playAuthorization: current.cps.playAuthorization,
      event,
      publication,
      state,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ ok: false, reason: error?.code || 'PLAY_TRANSITION_FAILED' }, { status: 500 });
  }
}
