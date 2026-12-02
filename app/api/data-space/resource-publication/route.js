import { createMultifederationPublicationService, createResourcePublicationService } from '../../../../lib/acsm/dataResourcePublication.mjs';
import { publicationAdminAllowed, publicationError, requireSameOrigin } from '../../../../lib/acsm/dataSpacePublication.mjs';
import { resolveOfficialAasSemanticMetadata } from '../../../../lib/acsm/officialAasSemanticMetadata.mjs';

export const dynamic = 'force-dynamic';
const response = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
function routeError(error) {
  if (error?.code === 'M2M_KEY_NOT_CONFIGURED') return response({ ok: false, error: { code: error.code, message: error.message } }, 503);
  const result = publicationError(error);
  return response(result.body, result.status);
}
function requireAdmin(request) {
  if (!process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET || !publicationAdminAllowed(request)) return response({ ok: false, error: { code: 'ADMIN_SESSION_REQUIRED', message: 'A valid ACSM administrator session is required.' } }, 401);
  return null;
}
function selectionFromUrl(request) {
  const query = new URL(request.url).searchParams;
  const resourceIds = query.getAll('resourceId').flatMap((value) => value.split(',')).filter(Boolean);
  return {
    providerId: query.get('providerId'),
    resourceIds,
    organization: query.get('organization'),
    federationName: query.get('federationName'),
    sidecarEndpoint: query.get('sidecarEndpoint'),
    federationAction: query.get('federationAction') || 'joinByName',
    governance: {
      accessTokenTtlMinutes: Number(query.get('accessTokenTtlMinutes') || 30),
      purposeBinding: query.get('purposeBinding') === 'true',
    },
  };
}
export async function GET(request) {
  const denied = requireAdmin(request); if (denied) return denied;
  try {
    const url = new URL(request.url);
    if (url.searchParams.get('mode') === 'memberships') {
      const memberships = await createMultifederationPublicationService().listMemberships(url.searchParams.get('providerId'));
      return response({ ok: true, organization: 'IFSC-GASPAR', memberships });
    }
    const service = createResourcePublicationService({ semanticResolver: resolveOfficialAasSemanticMetadata });
    if (url.searchParams.get('mode') === 'semantic') {
      return response({ ok: true, semanticMetadata: await service.semanticMetadata(url.searchParams.get('providerId')) });
    }
    if (url.searchParams.get('configuration') === 'true') return response(service.configuration());
    return response(await service.status(selectionFromUrl(request)));
  }
  catch (error) { return routeError(error); }
}
export async function PATCH(request) {
  try {
    requireSameOrigin(request);
    const denied = requireAdmin(request); if (denied) return denied;
    const input = await request.json();
    if (input?.confirmed !== true) return response({ ok: false, error: { code: 'PUBLICATION_CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required before adding resources.' } }, 400);
    const result = await createMultifederationPublicationService().addResources(input);
    return response(result.body, result.httpStatus);
  } catch (error) { return routeError(error); }
}
export async function POST(request) {
  try {
    requireSameOrigin(request);
    const denied = requireAdmin(request); if (denied) return denied;
    const input = await request.json();
    if (input?.confirmed !== true) return response({ ok: false, error: { code: 'PUBLICATION_CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required before publication.' } }, 400);
    const result = await createResourcePublicationService({ semanticResolver: resolveOfficialAasSemanticMetadata }).publish(input);
    return response(result.body, result.httpStatus);
  } catch (error) { return routeError(error); }
}
