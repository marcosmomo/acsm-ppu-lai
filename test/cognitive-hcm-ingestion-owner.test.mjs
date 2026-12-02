import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  dispatchFrontendCognitiveKnowledgeRegistration,
  resolveCognitiveHcmIngestionOwner,
} from '../lib/acsm/cognitiveHcmIngestionOwner.mjs';

test('frontend remains the default owner and invalid values fail closed', () => {
  assert.equal(resolveCognitiveHcmIngestionOwner({}), 'frontend');
  assert.equal(resolveCognitiveHcmIngestionOwner({ ACSM_COGNITIVE_HCM_INGESTION_OWNER: 'BACKEND' }), 'backend');
  assert.throws(
    () => resolveCognitiveHcmIngestionOwner({ ACSM_COGNITIVE_HCM_INGESTION_OWNER: 'both' }),
    /frontend or backend/
  );
});

test('frontend mode dispatches exactly one cognitive HCM registration', async () => {
  const received = [];
  const dispatch = dispatchFrontendCognitiveKnowledgeRegistration({
    owner: 'frontend',
    registerKnowledge: async (payload) => received.push(payload),
    payload: { cpsId: 'cpslai1', source: 'learning' },
  });
  assert.equal(dispatch.dispatched, true);
  await dispatch.result;
  assert.deepEqual(received, [{ cpsId: 'cpslai1', source: 'learning' }]);
});

test('backend and unresolved modes suppress only frontend HCM registration', () => {
  let calls = 0;
  for (const owner of ['backend', null]) {
    const dispatch = dispatchFrontendCognitiveKnowledgeRegistration({
      owner,
      registerKnowledge: () => { calls += 1; },
      payload: { cpsId: 'cpslai2' },
    });
    assert.equal(dispatch.dispatched, false);
  }
  assert.equal(calls, 0);
});

test('CPSContext keeps analytics and knowledge-store updates outside the HCM owner gate', () => {
  const source = fs.readFileSync(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
  const cognitiveBranch = source.slice(
    source.indexOf('const knowledgeRegistrationPayload = buildCognitiveHcmPayload'),
    source.indexOf("type: 'analytics_refresh'", source.indexOf('const knowledgeRegistrationPayload = buildCognitiveHcmPayload'))
  );
  assert.match(cognitiveBranch, /dispatchFrontendCognitiveKnowledgeRegistration/);
  assert.match(cognitiveBranch, /setCpsAnalyticsState/);
  assert.match(cognitiveBranch, /updateKnowledgeStoreFromAnalytics/);
  assert.match(cognitiveBranch, /runSystemAnalytics/);
});
