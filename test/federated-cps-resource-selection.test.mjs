import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_FEDERATED_CPS_RESOURCE_ID, FEDERATED_CPS_RESOURCES } from '../lib/acsm/federatedCpsResources.mjs';

test('logical CPS resources do not expose provider collection names', () => {
  assert.equal(DEFAULT_FEDERATED_CPS_RESOURCE_ID, 'operational-data');
  assert.deepEqual(FEDERATED_CPS_RESOURCES.map((resource) => resource.id), [
    'operational-data', 'cognitive-knowledge', 'lifecycle-events', 'hcm-episodes', 'hcm-knowledge',
  ]);
  assert.deepEqual(FEDERATED_CPS_RESOURCES.filter((resource) => resource.consumable).map((resource) => resource.id), ['operational-data']);
  assert.doesNotMatch(JSON.stringify(FEDERATED_CPS_RESOURCES), /operational_records|cognitive_knowledge|ppu_events|hcm_episodes|hcm_knowledge|mongodb/i);
});

test('Discovery Data preserves resource selection and keeps existing contract and data routes', () => {
  const modal = fs.readFileSync(path.resolve('components/FederatedCpsDiscoveryModal.js'), 'utf8');
  const access = fs.readFileSync(path.resolve('components/CpsServicesCatalog.js'), 'utf8');
  assert.match(modal, /resourceSelections\[selectedAsset\.selectionId\]/);
  assert.match(modal, /enableResourceSelection=\{[\s\S]*cpslai\[123\][\s\S]*selectedAsset\.equipmentSlug/);
  for (const text of ['Select Data Resource', 'Read Selected Resource', 'Authorization remains equipment + permission=data', 'Requires provider and Sidecar contract extension']) assert.ok(access.includes(text), `missing UI text: ${text}`);
  assert.match(access, /onClick=\{\(\) => read\('data'\)\}/);
  assert.match(access, /onClick=\{\(\) => read\('aas'\)\}/);
  assert.match(access, /contract\.status !== 'active'/);
  assert.doesNotMatch(access, /operational_records|cognitive_knowledge|ppu_events|hcm_episodes|hcm_knowledge/);
});
