import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const component = fs.readFileSync('components/PlayFase.js', 'utf8');

test('only the CPS-LAI-01 card mounts the existing HCM controls in modal mode', () => {
  assert.match(component, /import HCMOperationalControls from '\.\/HCMOperationalControls'/);
  assert.match(component, /\[cps\?\.id, cps\?\.cpsId, cps\?\.topic, cps\?\.baseTopic\][\s\S]*?normalizeCpsId\(candidate\) === 'cpslai1'/);
  assert.match(component, /\{isCpsLai1 \? \([\s\S]*?<HCMOperationalControls[\s\S]*?cpsId="cpslai1"[\s\S]*?buttonLabel="HCM \/ Human Decision"[\s\S]*?modal[\s\S]*?\) : null\}/);
  assert.equal((component.match(/buttonLabel="HCM \/ Human Decision"/g) || []).length, 1);
  assert.ok(component.indexOf('buttonLabel="HCM / Human Decision"') < component.indexOf('{isRunning && ('), 'HCM action must remain visible before the scrollable state-specific actions');
});
