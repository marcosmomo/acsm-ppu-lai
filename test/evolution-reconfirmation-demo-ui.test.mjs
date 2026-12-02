import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { assessEvolutionReconfirmationDemoAccess } from '../lib/evolution/evolutionReconfirmationStore.mjs';

test('demo reconfirmation is disabled by default, loopback-only, same-origin, and refused in production', () => {
  const base = { requestUrl: 'http://localhost:3000/api/acsm/evolution/reconfirmation', origin: 'http://localhost:3000', write: true };
  assert.equal(assessEvolutionReconfirmationDemoAccess({ ...base, enabled: undefined, nodeEnv: 'development' }).status, 'DISABLED');
  assert.equal(assessEvolutionReconfirmationDemoAccess({ ...base, enabled: 'true', nodeEnv: 'production' }).code,
    'DEMO_WRITES_FORBIDDEN_IN_PRODUCTION');
  assert.equal(assessEvolutionReconfirmationDemoAccess({ ...base, enabled: 'true', nodeEnv: 'development',
    requestUrl: 'http://192.168.1.10:3000/api/acsm/evolution/reconfirmation' }).code, 'LOCAL_DEMO_LOOPBACK_REQUIRED');
  assert.equal(assessEvolutionReconfirmationDemoAccess({ ...base, enabled: 'true', nodeEnv: 'development',
    origin: 'https://remote.example' }).code, 'LOCAL_DEMO_SAME_ORIGIN_REQUIRED');
  assert.equal(assessEvolutionReconfirmationDemoAccess({ ...base, enabled: 'true', nodeEnv: 'development' }).allowed, true);
});

test('Plug Evolution confirmation UI is tied to a verified observation and labels demo identity as unauthenticated', async () => {
  const panel = await readFile(new URL('../components/CpsFunctionalityPanel.js', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/acsm/evolution/reconfirmation/route.js', import.meta.url), 'utf8');
  assert.match(panel, /Confirm Evolution/);
  assert.match(panel, /verifiedObservationAvailable/);
  assert.match(panel, /Evolution Reconfirmation/);
  assert.match(panel, /UNAUTHENTICATED/);
  assert.match(panel, /NOT_RECONFIRMED/);
  assert.match(panel, /aasDocumentHash/);
  assert.match(panel, /DEMO_ENABLED/);
  assert.match(route, /body\?\.author != null \|\| body\?\.authorization != null/);
  assert.match(route, /DEMO_STORE_MUST_BE_SEPARATE/);
  assert.match(route, /ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED/);
  assert.doesNotMatch(panel, /approveGovernanceProfile|governancePermitsPlay|playCPS/);
});
