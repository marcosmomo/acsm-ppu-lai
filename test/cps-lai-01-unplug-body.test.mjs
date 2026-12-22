import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('CPS-LAI-01 Unplug consumes the request body once and preserves backend HTTP errors', () => {
  const route = fs.readFileSync('app/api/acsm/plug/route.js', 'utf8');
  const context = fs.readFileSync('context/CPSContext.js', 'utf8');

  assert.match(route, /requested = await request\.json\(\)/);
  assert.doesNotMatch(route, /request\.clone\(\)\.json\(\)/);
  assert.match(route, /post\(\{ json: async \(\) => requested \}\)/);
  assert.match(context, /const lifecycleBody = await lifecycleResponse\.text\(\)/);
  assert.match(context, /HTTP \$\{lifecycleResponse\.status\}/);
  assert.doesNotMatch(context.slice(context.indexOf('const unplugCPS'), context.indexOf('const enterMaintenance')), /lifecycleResponse\.json\(\)/);
});
