import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../components/CPSAnalyticsFromContext.js', import.meta.url),
  'utf8'
);

test('CPS-LAI-02 physical OEE bypasses only the generic MQTT analytics waiting gate', () => {
  assert.match(
    source,
    /effectiveCpsId === 'cpslai2'[\s\S]{0,160}physicalMonitoring\?\.oee \|\| cps\?\.physicalOee/
  );
  assert.match(
    source,
    /if \(!hasData && effectiveCpsId !== 'cpslai1' && !hasCpsLai2PhysicalOee\)/
  );
  assert.match(
    source,
    /<PhysicalOeeExperimentalPanel[\s\S]{0,180}onControl=\{configurePhysicalOee\}/
  );
});

test('physical-only loading does not enable cognitive or HCM panels', () => {
  assert.match(
    source,
    /effectiveCpsId !== 'cpslai1' && hasData && deferredEnhancementsReady && <GenerativeAIInterpretationPanel/
  );
  assert.match(source, /effectiveCpsId !== 'cpslai1' && hasData && <div/);
});
