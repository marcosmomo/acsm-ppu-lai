import { randomUUID } from 'node:crypto';
import { authorizeAcsmDataSpace, errorResponse, queryAcsmDataSpace } from '../../lib/acsm/dataSpaceQuery.mjs';

export const ACSM_SYSTEM_IDENTITY = Object.freeze({
  slug: 'acsm-ppu-lai',
  name: 'ACSM-PPU-LAI',
  assetType: 'ManufacturingLifecycleManagementSystem',
});

export const ACSM_SYSTEM_SERVICES = Object.freeze([
  { id: 'operational-state', name: 'System Operational State', endpoint: '/api/data', collections: ['cps_operational_state'] },
  { id: 'governance', name: 'Operational Governance', endpoint: '/api/governance/profiles', collections: ['governance_profiles', 'governance_history', 'governance_pending_actions'] },
  { id: 'hcm', name: 'Human-Centric Manufacturing', endpoint: '/api/hcm/episodes', collections: ['hcm_episodes', 'hcm_events', 'hcm_knowledge', 'hcm_decisions', 'hcm_effectiveness', 'hcm_level2_projections'] },
  { id: 'analytics', name: 'System Analytics', endpoint: '/api/analytics/latest', collections: ['system_analytics_state', 'system_analytics_history'] },
]);

const ROUTES = Object.freeze({
  '/api/governance/profiles': 'governance/profiles',
  '/api/governance/history': 'governance/history',
  '/api/governance/pending-actions': 'governance/pending-actions',
  '/api/hcm/episodes': 'hcm/episodes',
  '/api/hcm/events': 'hcm/events',
  '/api/hcm/knowledge': 'hcm/knowledge',
  '/api/hcm/decisions': 'hcm/decisions',
  '/api/hcm/effectiveness': 'hcm/effectiveness',
  '/api/hcm/level2': 'hcm/level2',
  '/api/analytics/latest': 'system-analytics/latest',
  '/api/analytics/history': 'system-analytics/history',
});

const json = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
};

function internalUrl(source, pathname) {
  const url = new URL(source, 'http://127.0.0.1');
  url.pathname = pathname;
  return url.toString();
}

async function query(db, requestUrl, resourcePath) {
  return queryAcsmDataSpace({ db, resourcePath, url: internalUrl(requestUrl, `/api/${resourcePath}`), databaseName: 'acsm_ppu_lai_db' });
}

export function createAcsmSystemHandler({ db, token }) {
  return async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (request.method !== 'GET') return json(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'This API is read-only.' } }, { Allow: 'GET' });
      authorizeAcsmDataSpace(request.headers, token);
      if (url.pathname === '/api/description') return json(response, 200, {
        ...ACSM_SYSTEM_IDENTITY,
        description: 'Read-only federated access to ACSM operational governance, HCM and system analytics services.',
        aasId: null,
        eclassIrdi: null,
        readOnly: true,
      });
      if (url.pathname === '/api/services') return json(response, 200, { identity: ACSM_SYSTEM_IDENTITY, services: ACSM_SYSTEM_SERVICES });
      if (url.pathname === '/api/data') {
        const [operational, analytics, hcm, governance] = await Promise.all([
          query(db, request.url, 'operational-states'),
          query(db, `${request.url.split('?')[0]}?limit=1`, 'system-analytics/latest'),
          query(db, `${request.url.split('?')[0]}?limit=1`, 'hcm/episodes'),
          query(db, `${request.url.split('?')[0]}?limit=1`, 'governance/profiles'),
        ]);
        const available = [operational, analytics, hcm, governance].some((result) => result.data.length > 0);
        return json(response, 200, {
          system: ACSM_SYSTEM_IDENTITY,
          state: available ? 'available' : 'unavailable',
          data: {
            operationalStates: operational.data,
            systemAnalytics: analytics.data,
            hcmEpisodes: hcm.data,
            governanceProfiles: governance.data,
          },
          provenance: { database: 'acsm_ppu_lai_db', readOnly: true },
        });
      }
      const resourcePath = ROUTES[url.pathname];
      if (!resourcePath) return json(response, 404, { error: { code: 'NOT_FOUND', message: 'Resource not found.' } });
      return json(response, 200, await query(db, request.url, resourcePath));
    } catch (error) {
      const result = errorResponse(error);
      return json(response, result.status, result.body, result.status === 401 ? { 'WWW-Authenticate': 'Bearer realm="acsm-system"' } : {});
    }
  };
}
