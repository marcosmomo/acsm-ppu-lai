import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = async (relative) => readFile(new URL(relative, import.meta.url), 'utf8');

test('Evolution endpoint accepts only an explicit observation selector in addition to exact cycle identity', async () => {
  const route = await read('../app/api/acsm/evolution/route.js');
  assert.match(route, /evolutionEventId:\s*params\.get\('evolutionEventId'\)/);
  assert.match(route, /plugCycleId:\s*params\.get\('plugCycleId'\)/);
});

test('Plug Phase panel selects actual persisted observations without invoking PPU transitions', async () => {
  const panel = await read('../components/CpsFunctionalityPanel.js');
  const preview = await read('../components/AasFunctionalCapabilitiesPreview.js');
  assert.match(panel, /evolutionEventId:\s*selectedEvolutionEventId/);
  assert.match(panel, /onEvolutionObservationSelect=\{setSelectedEvolutionEventId\}/);
  assert.match(preview, /selectedEvolution\?\.observations/);
  assert.match(preview, /observation\.evolutionEventId/);
  assert.match(preview, /onEvolutionObservationSelect\?\.\(observation\.evolutionEventId\)/);
  assert.match(preview, /originatingPlugEventId/);
  assert.match(preview, /not physical execution evidence/i);
  assert.doesNotMatch(panel, /plugCPS|addCPS|unplugCPS|approveGovernance|rejectGovernance/);
});

test('Evolution history labels are data-derived and responsive', async () => {
  const preview = await read('../components/AasFunctionalCapabilitiesPreview.js');
  const css = await read('../app/globals.css');
  assert.match(preview, /observation\?\.observationType/);
  assert.match(preview, /observation\?\.status/);
  assert.match(preview, /observation\?\.differences/);
  assert.match(css, /\.aas-evolution-history-item\[aria-pressed='true'\]/);
  assert.match(css, /\.aas-evolution-provenance/);
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*?\.aas-evolution-history-item/);
});
