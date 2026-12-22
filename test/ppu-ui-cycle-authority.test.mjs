import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('Plug actions and Unplug identity use one authoritative cycle projection', () => {
  const plugUi = fs.readFileSync('components/PlugFase.js', 'utf8');
  const context = fs.readFileSync('context/CPSContext.js', 'utf8');

  assert.match(plugUi, /const inPlay = lifecyclePhase === 'play'/);
  assert.doesNotMatch(plugUi, /cpsNamesInPlay/);
  assert.match(plugUi, /handleUnplug\(cps, authoritativeProfile\)/);
  assert.match(context, /const currentProfile = governanceProfilesRef\.current/);
  assert.match(context, /expectedProfile && !sameCycleIdentity\(expectedProfile, currentProfile\)/);
  assert.doesNotMatch(context, /const governanceProfile = cps\.governanceProfile \|\|/);
});
