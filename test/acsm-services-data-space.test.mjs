import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildPublicationPayload,
  createDataSpacePublicationService,
  getPublicationPreview,
} from '../lib/acsm/dataSpacePublication.mjs';

const input = Object.freeze({
  cpsId: 'acsm-ppu-lai',
  organization: 'IFSC-GASPAR',
  federationName: 'IFSC',
  federationType: 'Open',
  sidecarEndpoint: 'https://sidecar.example.org',
});

test('ACSM publication identity is system-specific and does not invent an AAS', async () => {
  const preview = await getPublicationPreview('acsm-ppu-lai');
  assert.equal(preview.cpsId, 'acsm-ppu-lai');
  assert.equal(preview.name, 'ACSM-PPU-LAI');
  assert.equal(preview.baseUrl, 'http://127.0.0.1:3110');
  assert.equal(preview.organization, 'IFSC-GASPAR');
  assert.deepEqual(preview.federation.create, { name: 'IFSC', type: 'Open' });
  assert.deepEqual(preview.capabilities, [
    'SystemOperationalState',
    'OperationalGovernance',
    'HumanCentricManufacturing',
    'SystemAnalytics',
  ]);
  for (const field of ['aasId', 'aasSha256', 'assetId', 'eclassIrdi']) {
    assert.equal(Object.hasOwn(preview, field), false);
  }
});

test('ACSM M2M payload uses only the fixed system identity and read-only capabilities', async () => {
  const payload = await buildPublicationPayload({
    ...input,
    equipmentSlug: 'cpslai1',
    baseUrl: 'http://attacker.invalid',
    capabilities: ['InventedCapability'],
  });
  assert.deepEqual(payload, {
    name: 'ACSM-PPU-LAI',
    baseUrl: 'http://127.0.0.1:3110',
    sidecarEndpoint: 'https://sidecar.example.org',
    organization: 'IFSC-GASPAR',
    equipmentSlug: 'acsm-ppu-lai',
    capabilities: ['SystemOperationalState', 'OperationalGovernance', 'HumanCentricManufacturing', 'SystemAnalytics'],
    federation: { create: { name: 'IFSC', type: 'Open' } },
    governance: { accessTokenTtlMinutes: 15, requiresManualApproval: false },
  });
});

test('existing ACSM federation registration is recognized without a duplicate POST', async () => {
  const methods = [];
  const service = createDataSpacePublicationService({
    env: { M2M_API_KEY: 'test-only-server-key' },
    fetchImpl: async (_url, options) => {
      methods.push(options.method);
      return Response.json({ items: [{
        equipmentSlug: 'acsm-ppu-lai',
        participantId: 'urn:dataspace:participant:ifsc-gaspar:acsm',
        assetId: 'asset-acsm',
        sidecarRegistered: false,
      }] });
    },
  });
  const result = await service.publish(input);
  assert.equal(result.status, 409);
  assert.equal(result.body.state, 'REGISTERED_IN_CATALOG');
  assert.equal(result.body.sidecarRegistered, false);
  assert.deepEqual(methods, ['GET']);
});

test('header and existing modal expose two functional ACSM services', () => {
  const main = fs.readFileSync(path.resolve('components/MainComponent.js'), 'utf8');
  const modal = fs.readFileSync(path.resolve('components/ApiCatalogModal.js'), 'utf8');
  const cpsCatalog = fs.readFileSync(path.resolve('components/CpsServicesCatalog.js'), 'utf8');
  const styles = fs.readFileSync(path.resolve('app/globals.css'), 'utf8');
  assert.match(main, />\s*ACSM Services\s*</);
  assert.doesNotMatch(main, />\s*APIs\s*</);
  assert.match(modal, />System APIs</);
  assert.match(modal, />Data Space</);
  assert.match(modal, /DataResourcePublicationPanel/);
  assert.match(modal, /ConsumerRegistrationPanel/);
  assert.doesNotMatch(modal, /DataSpacePublicationPanel|Provider Registration|provider-registration/);
  assert.match(modal, /GET \/api\/acsm/);
  assert.match(modal, /useState\(''\)/);
  assert.match(modal, /Back to Services/);
  assert.match(modal, /className="cps-service-detail acsm-service-view"/);
  assert.match(styles, /\.modal\.play-api-modal\.acsm-services-modal \{[^}]*width: min\(590px, 94vw\)[^}]*height: auto[^}]*max-height: 85vh[^}]*min-height: 0[^}]*overflow: hidden/s);
  assert.match(styles, /\.modal\.play-api-modal\.acsm-services-modal\.is-service-open \{[^}]*width: min\(1180px, 96vw\)[^}]*max-height: 92vh/s);
  assert.match(styles, /\.acsm-services-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(styles, /\.acsm-services-grid \.cps-service-card \{[^}]*min-height: 240px[^}]*height: 240px/s);
  assert.match(styles, /\.acsm-service-view \{[^}]*overflow-y: auto/s);
  assert.match(styles, /@media \(max-width: 560px\)[\s\S]*?\.acsm-services-grid \{ grid-template-columns: 1fr; \}/);
  assert.match(cpsCatalog, /confirmed: true/);
  assert.match(cpsCatalog, /Publish to Data Space/);
  assert.match(cpsCatalog, /Confirm Publication/);
  assert.match(cpsCatalog, /Federation Catalog:/);
  assert.match(cpsCatalog, /Sidecar Association:/);
});
