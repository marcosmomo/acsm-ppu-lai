import http from 'node:http';

const port = 43143;
const validToken = 'mock-sidecar-token-never-persist-this-value';
const expiredToken = 'mock-expired-token-never-persist-this-value';
const assets = ['cpslai1', 'cpslai2', 'cpslai3'].map((cpsId) => ({
  cpsId, assetId: `asset-${cpsId}`, federationId: 'fed-d443a', equipmentSlug: cpsId,
  functionalities: [{ name: cpsId === 'cpslai1' ? 'assembly' : cpsId === 'cpslai2' ? 'inspection' : 'handling' }],
  resources: [{ id: 'operational', url: `http://127.0.0.1:${port}/api/proxy/${cpsId}/operational` }],
}));
const ppu = new Map(assets.map(({ cpsId }) => [cpsId, { state: 'unplugged', approved: false }]));

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function body(req) { return new Promise((resolve) => { let value = ''; req.on('data', (chunk) => { value += chunk; }); req.on('end', () => { try { resolve(value ? JSON.parse(value) : {}); } catch { resolve({}); } }); }); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname === '/health') return json(res, 200, { ok: true });
  if (url.pathname === '/api/v1/production-orders') {
    if (req.method !== 'GET') return json(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    if (req.headers.authorization !== 'Bearer mock-mes-read-token-with-minimum-32-chars') return json(res, 401, { error: { code: 'UNAUTHORIZED' } });
    return json(res, 200, { identity: 'mes-lai-01', orders: [{ id: 'PO-2026-001', status: 'in-progress' }] });
  }
  if (url.pathname === '/api/m2m/federations' && req.method === 'GET') return json(res, 200, { federations: [{ id: 'fed-d443a', name: 'D443A Experimental' }] });
  if (url.pathname === '/api/m2m/memberships') return json(res, 200, { memberships: assets.map((a) => ({ federationId: a.federationId, equipmentSlug: a.cpsId, status: 'active', resources: ['operational'] })) });
  if (url.pathname === '/api/m2m/discover') {
    const functionality = url.searchParams.get('functionality'); const federationId = url.searchParams.get('federationId');
    return json(res, 200, { assets: assets.filter((a) => (!functionality || a.functionalities[0].name === functionality) && (!federationId || a.federationId === federationId)) });
  }
  if (url.pathname === '/api/m2m/offer') {
    const asset = assets.find((a) => a.assetId === url.searchParams.get('assetId'));
    return asset ? json(res, 200, { offer: { offerId: `offer-${asset.cpsId}`, assetId: asset.assetId, federationId: asset.federationId, resources: ['operational'] } }) : json(res, 404, { error: { code: 'NOT_FOUND' } });
  }
  if (url.pathname === '/api/m2m/negotiate' && req.method === 'POST') {
    const input = await body(req);
    if (input.consumerIdentity !== 'mes-lai-01') return json(res, 403, { error: { code: 'IDENTITY_NOT_ALLOWED' } });
    return json(res, 200, { status: 'granted', contractRef: `contract-${input.assetId}`, federationId: 'fed-d443a', accessToken: validToken, tokenExpiresAt: '2099-01-01T00:00:00.000Z', deliveredToSidecar: true, resources: ['operational'] });
  }
  if (url.pathname === '/api/m2m/agreement') return json(res, 200, { effectiveStatus: 'active', agreement: { status: 'active', consumer: 'mes-lai-01', federationId: 'fed-d443a', resources: ['operational'] }, tokens: [{ status: 'active', deliveredToSidecar: true, permissions: ['operational'], expiresAt: '2099-01-01T00:00:00.000Z' }] });
  if (url.pathname.startsWith('/api/proxy/')) {
    const [, , , cpsId, resourceId] = url.pathname.split('/');
    const auth = req.headers.authorization;
    if (!auth) return json(res, 401, { error: { code: 'TOKEN_REQUIRED' } });
    if (auth === `Bearer ${expiredToken}`) return json(res, 401, { error: { code: 'TOKEN_EXPIRED' } });
    if (auth !== `Bearer ${validToken}`) return json(res, 401, { error: { code: 'TOKEN_INVALID' } });
    if (resourceId !== 'operational') return json(res, 403, { error: { code: 'RESOURCE_NOT_AUTHORIZED' } });
    if (url.searchParams.get('federationId') && url.searchParams.get('federationId') !== 'fed-d443a') return json(res, 403, { error: { code: 'FEDERATION_NOT_AUTHORIZED' } });
    return json(res, 200, { cpsId, resourceId, plane: 'data', synthetic: true, correlationId: 'D443A-PO-SYNTHETIC-001' });
  }
  if (url.pathname === '/api/data-space/federated/consume/operational') {
    if (req.headers.authorization !== `Bearer ${validToken}`) return json(res, 401, { error: { code: 'TOKEN_MISSING_OR_EXPIRED' } });
    const cpsId = url.searchParams.get('cpsId');
    return json(res, 200, { data: { cpsId, resourceId: 'operational', plane: 'data', via: 'acsm-backend', synthetic: true } });
  }
  const ppuMatch = url.pathname.match(/^\/mock\/ppu\/([^/]+)\/(plug|approve|play|stop|maintenance|return|unplug)$/);
  if (ppuMatch && req.method === 'POST') {
    const [, cpsId, action] = ppuMatch; const state = ppu.get(cpsId);
    if (!state) return json(res, 404, { error: { code: 'CPS_NOT_FOUND' } });
    if (action === 'approve') state.approved = true;
    else if (action === 'play' && !state.approved) return json(res, 409, { error: { code: 'GOVERNANCE_APPROVAL_REQUIRED' } });
    else state.state = ({ plug: 'plugged', play: 'running', stop: 'stopped', maintenance: 'maintenance', return: 'stopped', unplug: 'unplugged' })[action] || state.state;
    return json(res, 200, { cpsId, action, ...state, profileId: `profile-${cpsId}`, plugCycleId: `cycle-${cpsId}`, plugEventId: `event-${cpsId}` });
  }
  return json(res, 404, { error: { code: 'NOT_FOUND' } });
});
server.listen(port, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
