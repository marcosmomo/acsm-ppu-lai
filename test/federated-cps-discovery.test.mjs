import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createDataSpaceFederatedAccessService } from '../lib/acsm/dataSpaceFederatedAccess.mjs';

const env = {
  M2M_API_KEY: 'server-only-test-key',
  DATASPACE_ALLOWED_SIDECAR_HOSTS: 'sidecar.example.test',
};
const record = (slug, overrides = {}) => ({
  equipmentSlug: slug,
  name: `CPS ${slug}`,
  description: 'Laboratory conveyor system',
  equipmentType: 'Conveyor',
  assetId: `asset-${slug}`,
  owner: `owner-${slug}`,
  capabilities: ['MaterialTransport'],
  federation: { id: 'fed-ifsc', name: 'IFSC', type: 'Open' },
  sidecarEndpoint: 'https://sidecar.example.test',
  status: 'available',
  ...overrides,
});

test('federated discovery uses contract q, federationId and status parameters', async () => {
  const calls = [];
  const service = createDataSpaceFederatedAccessService({
    env,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({ results: [
        record('cpslai1'),
        record('cpslai2', { capabilities: ['QualityInspection'] }),
        record('cpslai3'),
      ] });
    },
  });
  const results = await service.searchCps({ q: 'QualityInspection', federationId: 'fed-ifsc', status: 'available' });
  assert.deepEqual(results.map((item) => item.equipmentSlug), ['cpslai2']);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/m2m/discover');
  assert.equal(url.searchParams.get('q'), 'QualityInspection');
  assert.equal(url.searchParams.get('federationId'), 'fed-ifsc');
  assert.equal(url.searchParams.get('status'), 'available');
  assert.equal(calls[0].options.headers['X-M2M-Key'], env.M2M_API_KEY);
  assert.doesNotMatch(JSON.stringify(results), /server-only-test-key/);
});

test('All Federations preserves external results without slug or organization filtering', async () => {
  const service = createDataSpaceFederatedAccessService({
    env,
    fetchImpl: async () => Response.json({ results: [
      record('cpslai1'), record('cpslai2'), record('cpslai3'),
      record('external-robot', { name: 'External Robot', organization: 'External Lab', federation: { id: 'fed-other', name: 'OTHER' } }),
      record('acsm-ppu-lai'),
      record('cpslai2', { assetId: 'offline', status: 'unavailable' }),
    ] }),
  });
  const results = await service.searchCps();
  assert.deepEqual(results.map((item) => item.equipmentSlug), ['cpslai1', 'cpslai2', 'cpslai3', 'external-robot', 'acsm-ppu-lai']);
  const external = results.find((item) => item.equipmentSlug === 'external-robot');
  assert.equal(external.organization, 'External Lab');
  assert.equal(external.federatedAccessSupported, false);
  assert.equal(results.find((item) => item.equipmentSlug === 'cpslai1').federatedAccessSupported, true);
});

test('selected IFSC federation is filtered only by the returned federation ID', async () => {
  const calls = [];
  const service = createDataSpaceFederatedAccessService({
    env,
    fetchImpl: async (url) => {
      calls.push(String(url));
      return Response.json({ results: [record('cpslai1'), record('external', { federation: { id: 'other', name: 'OTHER' } })] });
    },
  });
  const results = await service.searchCps({ federationId: 'fed-ifsc', status: 'available' });
  assert.deepEqual(results.map((item) => item.equipmentSlug), ['cpslai1']);
  assert.equal(new URL(calls[0]).searchParams.get('federationId'), 'fed-ifsc');
});

test('Discovery Data UI exposes search, empty/error states and explicit federated access without secrets', () => {
  const play = fs.readFileSync(path.resolve('components/PlayFase.js'), 'utf8');
  const modal = fs.readFileSync(path.resolve('components/FederatedCpsDiscoveryModal.js'), 'utf8');
  const access = fs.readFileSync(path.resolve('components/CpsServicesCatalog.js'), 'utf8');
  assert.match(play, />\s*Discovery Data\s*</);
  for (const label of ['Federated CPS Discovery', 'Keywords', 'Federation', 'All Federations', 'Status', 'Search', 'Open Federated Access', 'No federated CPS matched this search.', 'Metadata only', 'Organization', 'Owner', 'no federation-list endpoint']) {
    assert.match(modal, new RegExp(label));
  }
  assert.match(modal, /FederatedDataAccessPanel[\s\S]*cpsId=\{selectedAsset\.equipmentSlug\}[\s\S]*initialAsset=\{selectedAsset\}[\s\S]*selectionId=\{selectedAsset\.selectionId\}/);
  assert.match(modal, /type="submit"[^>]*federated-discovery-search/);
  assert.match(modal, /federations\.map\(\(item\) => <option key=\{item\.id\} value=\{item\.id\}>\{item\.name\}<\/option>\)/);
  assert.match(modal, /asset\.federatedAccessSupported/);
  assert.match(modal, /setSelectedAsset\(asset\)/);
  assert.match(modal, /setSelectedAsset\(null\)\}>Back to Results/);
  assert.match(modal, /key=\{asset\.selectionId\}/);
  assert.match(modal, /ACSM Administrative Credential/);
  assert.match(modal, /Sign In as Administrator/);
  assert.match(modal, /Administrator Authenticated/);
  assert.match(modal, /checkAdminSession\(\)/);
  assert.match(modal, /setAdminCredential\(''\)/);
  assert.match(modal, /onAuthenticationRequired=\{requireAuthentication\}/);
  assert.match(access, /\{!initialAsset \? <button[\s\S]*?Discover ACSM[\s\S]*?Discover CPS[\s\S]*?<\/button> : null\}/);
  assert.match(access, /body\?\.error\?\.code === 'ADMIN_SESSION_REQUIRED'[\s\S]*onAuthenticationRequired\?\.\(\)/);
  assert.doesNotMatch(modal, /M2M_API_KEY|X-M2M-Key|Bearer/);
  assert.equal((modal.match(/method:\s*['"]POST['"]/g) || []).length, 1, 'only the existing administrator session login may POST');
});

test('Discovery result cards are responsive, keep technical data collapsed and preserve access selection', () => {
  const modal = fs.readFileSync(path.resolve('components/FederatedCpsDiscoveryModal.js'), 'utf8');
  const css = fs.readFileSync(path.resolve('app/globals.css'), 'utf8');
  for (const label of ['Equipment Name', 'Availability', 'Equipment ID', 'Equipment Type', 'Organization', 'Federation', 'Capabilities', 'Published Resources', 'Technical Details']) {
    assert.match(modal, new RegExp(label));
  }
  for (const friendlyName of ['Operational Data', 'Cognitive Knowledge', 'PPU Lifecycle Events']) assert.match(modal, new RegExp(friendlyName));
  assert.match(modal, /<details className="federated-technical-details">[\s\S]*Owner[\s\S]*Asset ID[\s\S]*Sidecar Endpoint[\s\S]*Data URL[\s\S]*resource\.url/);
  assert.doesNotMatch(modal, /federated-resource-list/);
  assert.match(modal, /setSelectedAsset\(asset\)/);
  assert.match(css, /federated-discovery-results[^}]*repeat\(auto-fit,[^}]*minmax\(min\(100%, 320px\), 1fr\)/);
  assert.match(css, /federated-discovery-results[^}]*min-width:\s*0/);
  assert.match(css, /federated-discovery-results \.cps-service-card[^}]*overflow:\s*hidden/);
  assert.match(css, /federated-discovery-results dl[^}]*grid-template-columns:\s*repeat\(2,/);
  assert.match(css, /federated-discovery-open[^}]*width:\s*100%/);
});
