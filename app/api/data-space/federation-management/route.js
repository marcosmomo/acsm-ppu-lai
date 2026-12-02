import { createFederationManagementService, federationManagementError } from '../../../../lib/acsm/federationManagement.mjs';
import { publicationAdminAllowed, requireSameOrigin } from '../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';
const response = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
function denied(request) {
  return process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET && publicationAdminAllowed(request) ? null
    : response({ ok: false, error: { code: 'ADMIN_SESSION_REQUIRED', message: 'A valid ACSM administrator session is required.' } }, 401);
}
function routeError(error) { const result = federationManagementError(error); return response(result.body, result.status); }

export async function GET(request) {
  const unauthorized = denied(request); if (unauthorized) return unauthorized;
  try {
    const service = createFederationManagementService();
    const [federations, memberships] = await Promise.all([service.listFederations({ q: new URL(request.url).searchParams.get('q') || '' }), service.listMemberships()]);
    return response({ ok: true, organization: 'IFSC-GASPAR', source: { federations: 'GET /api/m2m/federations', memberships: 'GET /api/m2m/memberships' }, federations: federations.federations, memberships: memberships.memberships, approval: { endpoint: 'PATCH /api/m2m/memberships', enabled: false, reason: 'Owner authorization has not been validated.' } });
  } catch (error) { return routeError(error); }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const unauthorized = denied(request); if (unauthorized) return unauthorized;
    const input = await request.json();
    if (input?.confirmed !== true) return response({ ok: false, error: { code: 'FEDERATION_CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required before a federation write.' } }, 400);
    const service = createFederationManagementService();
    if (input.action === 'create') return response({ ok: true, ...(await service.createFederation(input)) }, 201);
    if (input.action === 'join') return response({ ok: true, ...(await service.joinFederation(input)) }, 201);
    return response({ ok: false, error: { code: 'FEDERATION_ACTION_INVALID', message: 'Action must be create or join.' } }, 400);
  } catch (error) { return routeError(error); }
}
