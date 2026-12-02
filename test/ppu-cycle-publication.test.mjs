import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildExecutionPpuEvent } from '../lib/acsm/ppuEventBuilder.mjs';
import { validateMessage, PPU_TOPIC } from '../services/cps-lai-01-persistence/src/contracts.js';

const base = {
  cpsId: 'cpslai1',
  transitionId: 'cpslai1-play-1720000000000-test',
  correlationId: 'cpslai1-play-1720000000000-test',
  commandId: 'cpslai1-play-1720000000000-test',
  previousState: 'stopped',
  occurredAt: '2026-10-25T12:00:00.000Z',
  actor: { id: 'acsm1', type: 'SYSTEM' },
  source: 'ACSM',
};

test('Play, Stop, Maintenance and Return use the current PPU contract with deterministic ids', () => {
  for (const operation of ['PLAY', 'STOP', 'MAINTENANCE', 'RETURN']) {
    for (const result of ['REQUESTED', 'ACKNOWLEDGED', 'COMPLETED', 'FAILED']) {
      const input = { ...base, operation, result, newState: result === 'COMPLETED' ? 'running' : null };
      const first = buildExecutionPpuEvent(input);
      const retry = buildExecutionPpuEvent(input);
      assert.equal(first.eventId, retry.eventId);
      assert.equal(first.correlationId, base.correlationId);
      assert.equal(first.commandId, base.commandId);
      assert.equal(first.previousState, 'stopped');
      assert.equal(validateMessage(PPU_TOPIC, first).ok, true);
    }
  }
});

test('execution builder remains restricted and the wiring only acknowledges explicit command ids', () => {
  assert.throws(() => buildExecutionPpuEvent({ ...base, operation: 'UNPLUG', result: 'REQUESTED' }), /PLAY, STOP/);
  const context = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  const route = fs.readFileSync(new URL('../app/api/acsm/ppu-events/route.js', import.meta.url), 'utf8');
  assert.match(context, /ackCommandId\s*&&/);
  assert.match(context, /result:\s*'ACKNOWLEDGED'/);
  assert.match(context, /result:\s*success \? 'COMPLETED' : 'FAILED'/);
  assert.match(route, /enqueuePpuOutboxEvent\(event\)/);
  assert.match(route, /publishPendingPpuEventsWithLocalClient/);
});

test('ACK and final result reuse the REQUESTED previousState for the same commandId', () => {
  const context = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');

  assert.match(
    context,
    /ppuCommandContextRef\.current\.set\(commandId,\s*\{[\s\S]*?previousState,[\s\S]*?requestedAt:/,
  );
  assert.match(
    context,
    /requestContext\s*=\s*ppuCommandContextRef\.current\.get\(ackCommandId\)/,
  );
  assert.match(
    context,
    /previousState:\s*requestContext\?\.previousState\s*\?\?\s*previousState/,
  );
  assert.match(context, /ppuCommandContextRef\.current\.delete\(ackCommandId\)/);
});
