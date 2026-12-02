import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  buildPublicationPayload,
  createAdminSessionCookie,
  createDataSpacePublicationService,
  getPublicationPreview,
  loadOfficialPublicationAsset,
  publicationAdminAllowed,
  requireSameOrigin,
  verifyDataSpaceAdminSession,
} from '../lib/acsm/dataSpacePublication.mjs';
import { GET as previewRoute } from '../app/api/data-space/registration/preview/route.js';
import { POST as validateRoute } from '../app/api/data-space/registration/validate/route.js';
import * as publicationRoute from '../app/api/data-space/registration/route.js';
import * as adminSessionRoute from '../app/api/data-space/registration/session/route.js';
import { resolveOfficialAasSemanticMetadata } from '../lib/acsm/officialAasSemanticMetadata.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../cps-defs');
const strongM2mKey = 'test-only-m2m-key-0123456789-abcdefghijkl';
const adminSessionSecret = 'test-only-admin-session-secret-0123456789';
const adminCredential = 'test-only-admin-credential-0123456789';
const registrationInput = Object.freeze({
  cpsId: 'cpslai1',
  organization: 'Laboratório de Automação',
  federationName: 'Federação de Teste',
  federationType: 'industrial',
  sidecarEndpoint: 'https://sidecar.example.org',
});
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

test('official AAS preview verifies catalog hash and derives the declared CPS-LAI-01 capability array', async () => {
  const preview = await getPublicationPreview('cpslai1', { rootDir });
  assert.equal(preview.cpsId, 'cpslai1');
  assert.equal(preview.aasSha256, 'b5ca586f90662dbebf5d829d92c2e53d342301b1378fb4ed0223641091ade692');
  assert.equal(preview.aasId, 'urn:ufsc:lai:ppu:cps-lai-01:aas');
  assert.equal(preview.assetId, 'urn:ufsc:lai:asset:cps-lai-01:distribution-conveyor');
  assert.deepEqual(preview.capabilities, ['MaterialTransport', 'ConveyorForward', 'ConveyorReverse', 'PieceSeparation', 'SlideActuation']);
  assert.equal(Object.hasOwn(preview, 'eclassIrdi'), false);
  const response = await previewRoute(new Request('http://localhost/api/data-space/registration/preview?cpsId=cpslai1'));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).aasSha256, preview.aasSha256);
});

test('official catalog is isolated to the three known CPS and derives each capability set from its own AAS', async () => {
  for (const [id, port] of [['cpslai1', 3101], ['cpslai2', 3102], ['cpslai3', 3103]]) {
    const asset = await loadOfficialPublicationAsset(id, { rootDir });
    assert.equal(asset.baseUrl, `http://127.0.0.1:${port}`);
    assert.ok(asset.capabilities.length > 0);
    assert.ok(asset.contentHash);
  }
  await assert.rejects(() => loadOfficialPublicationAsset('cpslai4', { rootDir }), { code: 'UNSUPPORTED_CPS' });
});

test('payload uses AAS identity/type and capabilities, fixed local base URL, and independent M2M governance', async () => {
  const payload = await buildPublicationPayload(registrationInput, { rootDir });
  assert.equal(payload.equipmentSlug, 'cpslai1');
  assert.equal(payload.baseUrl, 'http://127.0.0.1:3101');
  assert.match(payload.name, /Distribution\/Conveyor Station/);
  assert.equal(Object.hasOwn(payload, 'equipmentType'), false);
  assert.equal(Object.hasOwn(payload, 'aasId'), false);
  assert.equal(Object.hasOwn(payload, 'assetId'), false);
  assert.deepEqual(payload.capabilities, ['MaterialTransport', 'ConveyorForward', 'ConveyorReverse', 'PieceSeparation', 'SlideActuation']);
  assert.equal(payload.governance.requiresManualApproval, false);
  assert.equal(Object.hasOwn(payload, 'eclassIrdi'), false);
  const tampered = await buildPublicationPayload({ ...registrationInput, capabilities: ['InventedCapability'], assetId: 'other' }, { rootDir });
  assert.deepEqual(tampered.capabilities, payload.capabilities);
  assert.equal(Object.hasOwn(tampered, 'assetId'), false);
});

test('payload validation rejects insecure or malformed Sidecar endpoints and missing identities', async () => {
  for (const sidecarEndpoint of [
    'http://sidecar.example.org', 'https://localhost', 'https://127.0.0.1', 'https://sidecar.example.org/path',
    'https://user:pass@sidecar.example.org', 'https://sidecar.example.org/?x=1',
  ]) {
    await assert.rejects(() => buildPublicationPayload({ ...registrationInput, sidecarEndpoint }, { rootDir }), { code: 'INVALID_SIDECAR_ENDPOINT' });
  }
  await assert.rejects(() => buildPublicationPayload({ ...registrationInput, organization: '' }, { rootDir }), { code: 'INVALID_ORGANIZATION' });
});

test('administrator session cookie is signed, role-bound, expiring, and never accepts anonymous requests', () => {
  const now = Date.now();
  const cookie = createAdminSessionCookie({ subject: 'operator-1', expiresAt: Math.floor(now / 1000) + 60 }, adminSessionSecret);
  const header = `acsm_admin_session=${cookie}`;
  assert.equal(verifyDataSpaceAdminSession(header, adminSessionSecret, now), true);
  assert.equal(verifyDataSpaceAdminSession('', adminSessionSecret, now), false);
  assert.equal(verifyDataSpaceAdminSession(header, `${adminSessionSecret}x`, now), false);
  const expired = createAdminSessionCookie({ subject: 'operator-1', expiresAt: Math.floor(now / 1000) - 1 }, adminSessionSecret);
  assert.equal(verifyDataSpaceAdminSession(`acsm_admin_session=${expired}`, adminSessionSecret, now), false);
  const nonAdmin = createAdminSessionCookie({ subject: 'reader', roles: ['ACSM_READER'], expiresAt: Math.floor(now / 1000) + 60 }, adminSessionSecret);
  assert.equal(verifyDataSpaceAdminSession(`acsm_admin_session=${nonAdmin}`, adminSessionSecret, now), false);
});

test('publication mutations require same-origin and server-verified administrator session', () => {
  const request = new Request('http://localhost/api/data-space/registration', { method: 'POST', headers: { Origin: 'http://localhost' } });
  assert.doesNotThrow(() => requireSameOrigin(request));
  assert.doesNotThrow(() => requireSameOrigin(new Request('http://localhost:3000/api/data-space/registration', {
    method: 'POST', headers: { Origin: 'http://127.0.0.1:3000', 'Sec-Fetch-Site': 'same-origin', Host: 'untrusted.example' },
  })));
  assert.doesNotThrow(() => requireSameOrigin(new Request('http://127.0.0.1:3000/api/data-space/registration', {
    method: 'POST', headers: { Origin: 'http://localhost:3000', 'Sec-Fetch-Site': 'same-origin', 'X-Forwarded-Host': 'untrusted.example' },
  })));
  assert.throws(() => requireSameOrigin(new Request(request.url, { method: 'POST', headers: { Origin: 'https://attacker.example' } })), { code: 'CROSS_ORIGIN_REQUEST_REJECTED' });
  for (const rejected of [
    new Request('http://localhost:3000/api', { method: 'POST', headers: { Origin: 'http://localhost:3001', 'Sec-Fetch-Site': 'same-origin' } }),
    new Request('http://localhost:3000/api', { method: 'POST', headers: { Origin: 'https://localhost:3000', 'Sec-Fetch-Site': 'same-origin' } }),
    new Request('http://localhost:3000/api', { method: 'POST', headers: { Origin: 'http://127.0.0.1:3000', 'Sec-Fetch-Site': 'cross-site' } }),
  ]) assert.throws(() => requireSameOrigin(rejected), { code: 'CROSS_ORIGIN_REQUEST_REJECTED' });
  const cookie = createAdminSessionCookie({ subject: 'admin', expiresAt: Math.floor(Date.now() / 1000) + 60 }, adminSessionSecret);
  const authorized = new Request(request.url, { method: 'GET', headers: { Cookie: `acsm_admin_session=${cookie}` } });
  assert.equal(publicationAdminAllowed(authorized, { ACSM_DATA_SPACE_ADMIN_SESSION_SECRET: adminSessionSecret }), true);
  const anonymous = new Request(request.url);
  assert.equal(publicationAdminAllowed(anonymous, { ACSM_DATA_SPACE_ADMIN_SESSION_SECRET: adminSessionSecret }), false);
});

test('server-only administrator credential issues a short HttpOnly SameSite=Strict session and rejects invalid credentials', async () => {
  const previous = {
    credential: process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL,
    sessionSecret: process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET,
    m2m: process.env.M2M_API_KEY,
    sidecar: process.env.SIDECAR_ADMIN_SECRET,
  };
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  delete process.env.M2M_API_KEY;
  delete process.env.SIDECAR_ADMIN_SECRET;
  try {
    const origin = 'http://localhost';
    const bad = await adminSessionRoute.POST(new Request(`${origin}/api/data-space/registration/session`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Real-IP': 'test-bad-credential' },
      body: JSON.stringify({ credential: `${adminCredential}-wrong` }),
    }));
    assert.equal(bad.status, 401);

    const good = await adminSessionRoute.POST(new Request(`${origin}/api/data-space/registration/session`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Real-IP': 'test-good-credential' },
      body: JSON.stringify({ credential: adminCredential }),
    }));
    assert.equal(good.status, 200);
    const setCookie = good.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Max-Age=900/);
    assert.doesNotMatch(setCookie, /Secure/);
    assert.doesNotMatch(JSON.stringify(await good.json()), /test-only-admin-credential/);
    const cookie = setCookie.split(';')[0];
    const checked = await adminSessionRoute.GET(new Request(`${origin}/api/data-space/registration/session`, { headers: { Cookie: cookie } }));
    assert.equal(checked.status, 200);
    assert.equal((await checked.json()).authenticated, true);

    const expiredToken = createAdminSessionCookie({ subject: 'expired-admin', expiresAt: Math.floor(Date.now() / 1000) - 1 }, adminSessionSecret);
    const expired = await adminSessionRoute.GET(new Request(`${origin}/api/data-space/registration/session`, { headers: { Cookie: `acsm_admin_session=${expiredToken}` } }));
    assert.equal(expired.status, 401);

    const csrf = await adminSessionRoute.POST(new Request(`${origin}/api/data-space/registration/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': 'test-csrf' }, body: JSON.stringify({ credential: adminCredential }),
    }));
    assert.equal(csrf.status, 403);

    const loggedOut = await adminSessionRoute.DELETE(new Request(`${origin}/api/data-space/registration/session`, {
      method: 'DELETE', headers: { Origin: origin },
    }));
    assert.match(loggedOut.headers.get('set-cookie'), /Max-Age=0/);

    const secure = await adminSessionRoute.POST(new Request('https://localhost/api/data-space/registration/session', {
      method: 'POST', headers: { Origin: 'https://localhost', 'Content-Type': 'application/json', 'X-Real-IP': 'test-secure-cookie' },
      body: JSON.stringify({ credential: adminCredential }),
    }));
    assert.match(secure.headers.get('set-cookie'), /; Secure(?:;|$)/);
  } finally {
    for (const [key, value] of Object.entries({
      ACSM_DATA_SPACE_ADMIN_CREDENTIAL: previous.credential,
      ACSM_DATA_SPACE_ADMIN_SESSION_SECRET: previous.sessionSecret,
      M2M_API_KEY: previous.m2m,
      SIDECAR_ADMIN_SECRET: previous.sidecar,
    })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('authorized local aliases authenticate and retrieve official CPS-LAI-01/02 semantics without network access', async () => {
  const previousCredential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const previousSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  try {
    for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000']) {
      const login = await adminSessionRoute.POST(new Request('http://localhost:3000/api/data-space/registration/session', {
        method: 'POST',
        headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', 'X-Real-IP': `local-alias-${origin}` },
        body: JSON.stringify({ credential: adminCredential }),
      }));
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      assert.equal(publicationAdminAllowed(new Request('http://localhost:3000/api', { headers: { Cookie: cookie } }), {
        ACSM_DATA_SPACE_ADMIN_SESSION_SECRET: adminSessionSecret,
      }), true);
      for (const [providerId, eclassIrdi] of [
        ['cpslai1', '0173-1#01-AKL503#020'],
        ['cpslai2', '0173-1#01-ACK224#019'],
      ]) {
        const metadata = await resolveOfficialAasSemanticMetadata(providerId, { rootDir });
        assert.equal(metadata.semanticMetadataSource, 'Official AAS');
        assert.equal(metadata.eclassIrdi, eclassIrdi);
      }
    }
  } finally {
    if (previousCredential === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
    else process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = previousCredential;
    if (previousSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
    else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = previousSecret;
  }
});

test('sensitive validation requires admin session and builds the official payload without network calls', async () => {
  const oldCredential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const oldSessionSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  const request = new Request('http://localhost/api/data-space/registration/validate', {
    method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' }, body: JSON.stringify(registrationInput),
  });
  try {
    const anonymous = await validateRoute(request);
    assert.equal(anonymous.status, 401);
    const cookie = createAdminSessionCookie({ subject: 'test-admin', expiresAt: Math.floor(Date.now() / 1000) + 60 }, adminSessionSecret);
    const authenticated = new Request(request.url, { method: 'POST', headers: { Origin: 'http://localhost', Cookie: `acsm_admin_session=${cookie}`, 'Content-Type': 'application/json' }, body: JSON.stringify(registrationInput) });
    const response = await validateRoute(authenticated);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.valid, true);
    assert.equal(body.payload.equipmentSlug, 'cpslai1');
    assert.equal(body.payload.governance.requiresManualApproval, false);
    assert.equal(Object.hasOwn(body.payload, 'eclassIrdi'), false);
  } finally {
    if (oldCredential === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL; else process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = oldCredential;
    if (oldSessionSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET; else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = oldSessionSecret;
  }
});

test('validation reports every missing publication field with a stable error code', async () => {
  const oldCredential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const oldSessionSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  try {
    const cookie = createAdminSessionCookie({ subject: 'test-admin', expiresAt: Math.floor(Date.now() / 1000) + 60 }, adminSessionSecret);
    const response = await validateRoute(new Request('http://localhost/api/data-space/registration/validate', {
      method: 'POST',
      headers: { Origin: 'http://localhost', Cookie: `acsm_admin_session=${cookie}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpsId: 'cpslai1', organization: '', federationName: '', federationType: '', sidecarEndpoint: '' }),
    }));
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.error.code, 'PUBLICATION_CONFIGURATION_INCOMPLETE');
    assert.deepEqual(body.error.missingFields.map((field) => field.name), ['organization', 'federationName', 'federationType', 'sidecarEndpoint']);
  } finally {
    if (oldCredential === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL; else process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = oldCredential;
    if (oldSessionSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET; else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = oldSessionSecret;
  }
});

test('validation exposes M2M readiness without exposing the key or attempting publication', async () => {
  const previous = {
    credential: process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL,
    sessionSecret: process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET,
    m2m: process.env.M2M_API_KEY,
  };
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  delete process.env.M2M_API_KEY;
  try {
    const cookie = createAdminSessionCookie({ subject: 'test-admin', expiresAt: Math.floor(Date.now() / 1000) + 60 }, adminSessionSecret);
    const response = await validateRoute(new Request('http://localhost/api/data-space/registration/validate', {
      method: 'POST',
      headers: { Origin: 'http://localhost', Cookie: `acsm_admin_session=${cookie}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(registrationInput),
    }));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.valid, true);
    assert.equal(body.readyToPublish, false);
    assert.equal(body.blockers[0].code, 'M2M_NOT_CONFIGURED');
    assert.equal(JSON.stringify(body).includes(strongM2mKey), false);
  } finally {
    if (previous.credential === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL; else process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = previous.credential;
    if (previous.sessionSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET; else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = previous.sessionSecret;
    if (previous.m2m === undefined) delete process.env.M2M_API_KEY; else process.env.M2M_API_KEY = previous.m2m;
  }
});

test('publication route requires a valid admin session and explicit server-checked confirmation before any M2M request', async () => {
  const previous = {
    credential: process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL,
    sessionSecret: process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET,
    m2m: process.env.M2M_API_KEY,
  };
  process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = adminCredential;
  process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = adminSessionSecret;
  delete process.env.M2M_API_KEY;
  try {
    const url = 'http://localhost/api/data-space/registration';
    const anonymous = await publicationRoute.POST(new Request(url, {
      method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' }, body: JSON.stringify({ ...registrationInput, confirmed: true }),
    }));
    assert.equal(anonymous.status, 401);
    const cookie = createAdminSessionCookie({ subject: 'test-admin', expiresAt: Math.floor(Date.now() / 1000) + 60 }, adminSessionSecret);
    const unconfirmed = await publicationRoute.POST(new Request(url, {
      method: 'POST', headers: { Origin: 'http://localhost', Cookie: `acsm_admin_session=${cookie}`, 'Content-Type': 'application/json' }, body: JSON.stringify(registrationInput),
    }));
    assert.equal(unconfirmed.status, 400);
    assert.equal((await unconfirmed.json()).error.code, 'PUBLICATION_CONFIRMATION_REQUIRED');
  } finally {
    if (previous.credential === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL; else process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL = previous.credential;
    if (previous.sessionSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET; else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = previous.sessionSecret;
    if (previous.m2m === undefined) delete process.env.M2M_API_KEY; else process.env.M2M_API_KEY = previous.m2m;
  }
});

test('status lookup uses server-side X-M2M-Key and an empty discovery result means not published', async () => {
  const calls = [];
  const service = createDataSpacePublicationService({
    env: { M2M_API_KEY: strongM2mKey }, rootDir,
    fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); return jsonResponse({ results: [] }); },
  });
  const status = await service.status('cpslai1');
  assert.equal(status.state, 'NOT_PUBLISHED');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/m2m\/discover\?/);
  assert.equal(calls[0].options.headers['X-M2M-Key'], strongM2mKey);
  assert.doesNotMatch(JSON.stringify(status), /test-only-m2m-key/);
});

test('simulated publish performs status preflight, sends one POST, and reports partial Sidecar registration safely', async () => {
  const calls = [];
  const service = createDataSpacePublicationService({
    env: { M2M_API_KEY: strongM2mKey }, rootDir,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      if (options.method === 'GET') return jsonResponse({ results: [] });
      return jsonResponse({ participantId: 'participant-test', assetId: 'asset-test', equipmentSlug: 'cpslai1', sidecarRegistered: false });
    },
  });
  const result = await service.publish(registrationInput);
  assert.equal(result.status, 202);
  assert.equal(result.body.state, 'REGISTERED_IN_CATALOG');
  assert.equal(result.body.sidecarRegistered, false);
  assert.equal(result.body.equipmentSlug, 'cpslai1');
  assert.equal(calls.filter((call) => call.options.method === 'POST').length, 1);
  const posted = JSON.parse(calls.find((call) => call.options.method === 'POST').options.body);
  assert.deepEqual(posted.capabilities, ['MaterialTransport', 'ConveyorForward', 'ConveyorReverse', 'PieceSeparation', 'SlideActuation']);
  assert.equal(posted.governance.requiresManualApproval, false);
  assert.equal(posted.eclassIrdi, undefined);
  assert.equal(calls.find((call) => call.options.method === 'POST').options.headers['X-M2M-Key'], strongM2mKey);
  assert.doesNotMatch(JSON.stringify(result), /test-only-m2m-key/);
});

test('existing discovery record prevents a duplicate POST', async () => {
  const calls = [];
  const service = createDataSpacePublicationService({
    env: { M2M_API_KEY: strongM2mKey }, rootDir,
    fetchImpl: async (url, options) => { calls.push(options.method); return jsonResponse({ items: [{ equipmentSlug: 'cpslai1', participantId: 'participant-existing', sidecarRegistered: true }] }); },
  });
  const result = await service.publish(registrationInput);
  assert.equal(result.status, 409);
  assert.equal(result.body.state, 'M2M_ACCESS_CONFIGURED');
  assert.deepEqual(calls, ['GET']);
});

test('unsupported discovery response fails closed without attempting publication', async () => {
  const methods = [];
  const service = createDataSpacePublicationService({
    env: { M2M_API_KEY: strongM2mKey }, rootDir,
    fetchImpl: async (_url, options) => { methods.push(options.method); return jsonResponse({ unexpected: true }); },
  });
  await assert.rejects(() => service.publish(registrationInput), { code: 'M2M_DISCOVERY_RESPONSE_INVALID' });
  assert.deepEqual(methods, ['GET']);
});

test('Data Space UI never references or transmits the server M2M key', () => {
  const component = fs.readFileSync(path.resolve('components/CpsServicesCatalog.js'), 'utf8');
  assert.match(component, /Publish to Data Space/);
  assert.match(component, /Confirm Publication/);
  assert.match(component, /Publication Status/);
  assert.match(component, /Refresh Status/);
  assert.match(component, /Official AAS/);
  assert.match(component, /ACSM Administrative Credential/);
  assert.match(component, /Sign In as Administrator/);
  assert.match(component, /Generate JSON/);
  assert.match(component, /Copy JSON/);
  assert.match(component, /Validate Configuration/);
  assert.match(component, /Registration Successful/);
  assert.match(component, /Partial Registration/);
  assert.match(component, /Registration Failed/);
  assert.match(component, /Configuration Incomplete/);
  assert.match(component, /Ready to Publish/);
  assert.match(component, /credentials: 'same-origin'/);
  assert.match(component, /onClick=\{refreshStatus\}/);
  assert.match(component, /method: 'GET'[\s\S]*registration\?cpsId=/);
  assert.match(component, /statusRequestInFlight\.current/);
  assert.match(component, /Refreshing Status/);
  assert.match(component, /response\.status === 401/);
  assert.match(component, /response\.status === 403/);
  assert.match(component, /response\.status === 503/);
  assert.match(component, /response\.status >= 500/);
  assert.match(component, /method: 'POST'[\s\S]*confirmed: true/);
  assert.doesNotMatch(component, /M2M_API_KEY|X-M2M-Key/);

  const styles = fs.readFileSync(path.resolve('app/globals.css'), 'utf8');
  assert.match(styles, /dataspace-publication-panel pre \{[^}]*max-height: min\(52vh, 560px\)[^}]*overflow: auto/s);
  assert.match(styles, /\.dataspace-admin-login \{ display: grid/);
  assert.match(styles, /\.cps-services-modal \{[^}]*overflow-y: auto/s);
});

test('publication route fails closed for anonymous requests and never attempts an external request', async () => {
  const oldSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  const oldKey = process.env.M2M_API_KEY;
  delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  delete process.env.M2M_API_KEY;
  try {
    const getResponse = await publicationRoute.GET(new Request('http://localhost/api/data-space/registration?cpsId=cpslai1'));
    assert.equal(getResponse.status, 503);
    const postResponse = await publicationRoute.POST(new Request('http://localhost/api/data-space/registration', {
      method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' }, body: JSON.stringify(registrationInput),
    }));
    assert.equal(postResponse.status, 503);
  } finally {
    if (oldSecret === undefined) delete process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
    else process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET = oldSecret;
    if (oldKey === undefined) delete process.env.M2M_API_KEY;
    else process.env.M2M_API_KEY = oldKey;
  }
});
