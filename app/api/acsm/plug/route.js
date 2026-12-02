import { NextResponse } from 'next/server';
import {
  getPlugState,
  transitionPlugAssetLifecycle,
  updatePlugSnapshot,
} from '../../../../lib/acsm/plugStore.mjs';
import { executeAcsmUnplug } from '../../../../lib/acsm/unplugLifecycle.mjs';
import {
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  enqueuePpuOutboxEvent,
  getActiveGovernanceProfile,
  validateGovernancePlugCycleForUnplug,
  ppuOutboxRepository,
} from '../../../../services/governance/governanceStore.js';
import {
  buildPlugRequestedPpuEvent,
  buildUnplugOutcomePpuEvent,
  buildUnplugRequestedPpuEvent,
} from '../../../../lib/acsm/ppuEventBuilder.mjs';
import { sanitizeOutboxError } from '../../../../lib/acsm/ppuOutbox.mjs';
import { publishPendingPpuEventsWithLocalClient } from '../../../../lib/acsm/ppuMqttPublisher.mjs';
import { createPlugPostHandler } from '../../../../lib/acsm/plugPostHandler.mjs';
import { enrichPlugStateWithSemanticIdentification } from '../../../../lib/acsm/cpsSemanticIdentification.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const state = await enrichPlugStateWithSemanticIdentification(getPlugState());
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
}

const post = createPlugPostHandler({
  jsonResponse: (body, options) => NextResponse.json(body, options),
  getPlugState,
  transitionPlugAssetLifecycle,
  updatePlugSnapshot,
  executeAcsmUnplug,
  closeGovernancePlugCycle,
  createGovernanceProfileForPlug,
  getActiveGovernanceProfile,
  enqueuePpuOutboxEvent,
  buildPlugRequestedPpuEvent,
  sanitizeOutboxError,
  isEvolutionRequested: () => process.env.ACSM_EVOLUTION_OBSERVER_ENABLED != null &&
    process.env.ACSM_EVOLUTION_OBSERVER_ENABLED !== 'false',
});

export async function POST(request) {
  const requested = await request.clone().json().catch(() => null);
  const transition = requested?.lifecycleTransition;
  const phase = String(transition?.phase || '').toLowerCase();
  let unplugContext = null;
  if (['unplug', 'unplugged'].includes(phase) && transition?.cpsId &&
      ['cpslai1', 'cpslai2', 'cpslai3'].includes(String(transition.cpsId).trim().toLowerCase().replace(/[^a-z0-9]/g, ''))) {
    const rawTimestamp = transition.timestamp ?? requested?.ts;
    const parsedTimestamp = typeof rawTimestamp === 'number' ? rawTimestamp : Date.parse(rawTimestamp || '');
    const requestedAt = Number.isFinite(parsedTimestamp) ? new Date(parsedTimestamp).toISOString() : new Date().toISOString();
    const state = getPlugState();
    const normalizedCpsId = String(transition.cpsId).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const asset = (state.assets || []).find((candidate) =>
      [candidate?.cps?.cpsId, candidate?.cps?.id, candidate?.interfaces?.baseTopic]
        .some((value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedCpsId)
    );
    const identity = {
      cpsId: transition.cpsId,
      profileId: transition.profileId,
      plugCycleId: transition.plugCycleId,
      plugEventId: transition.plugEventId,
    };
    const unplugEventId = String(transition.unplugEventId || '');
    let validated;
    try {
      if (!unplugEventId) throw Object.assign(new Error('unplugEventId is required.'), {
        code: 'GOVERNANCE_UNPLUG_IDENTITY_REQUIRED', status: 400,
      });
      validated = validateGovernancePlugCycleForUnplug({ ...identity, unplugEventId });
    } catch (error) {
      return NextResponse.json({ ok: false, reason: error?.code || 'GOVERNANCE_UNPLUG_IDENTITY_CONFLICT',
        error: error?.message || 'Unplug cycle identity could not be validated.', ...(error?.details || {}) },
      { status: Number(error?.status) || 409, headers: { 'Cache-Control': 'no-store' } });
    }
    unplugContext = {
      ...identity,
      unplugEventId,
      profile: validated.profile,
      occurredAt: requestedAt,
      previousState: asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase || null,
    };
    try {
      enqueuePpuOutboxEvent(buildUnplugRequestedPpuEvent(unplugContext));
    } catch (error) {
      console.error('[PPU_OUTBOX_UNPLUG_REQUEST_PREPARATION_FAILED]', sanitizeOutboxError(error));
    }
    try {
      await publishPendingPpuEventsWithLocalClient({
        repository: ppuOutboxRepository,
        eventFilter: (entry) => entry?.payload?.cpsId === unplugContext.cpsId &&
          entry?.payload?.correlationId === unplugContext.plugCycleId,
      });
    } catch (error) {
      console.error('[PPU_OUTBOX_PUBLICATION_FAILED]', sanitizeOutboxError(error));
    }
  }
  const response = await post(request);
  const result = await response.clone().json().catch(() => null);
  if (unplugContext) {
    try {
      const outcome = buildUnplugOutcomePpuEvent({
        ...unplugContext,
        occurredAt: new Date().toISOString(),
        result: result?.ok === true ? 'COMPLETED' : 'FAILED',
        failure: result?.ok === true ? null : {
          reason: result?.reason || result?.error || `HTTP_${response.status}`,
          status: response.status,
        },
      });
      enqueuePpuOutboxEvent(outcome);
    } catch (error) {
      console.error('[PPU_OUTBOX_UNPLUG_OUTCOME_PREPARATION_FAILED]', sanitizeOutboxError(error));
    }
    try {
      await publishPendingPpuEventsWithLocalClient({
        repository: ppuOutboxRepository,
        eventFilter: (entry) => entry?.payload?.cpsId === unplugContext.cpsId &&
          entry?.payload?.correlationId === unplugContext.plugCycleId,
      });
    } catch (error) {
      console.error('[PPU_OUTBOX_PUBLICATION_FAILED]', sanitizeOutboxError(error));
    }
  }
  return response;
}
