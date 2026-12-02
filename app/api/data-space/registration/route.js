import {
  createDataSpacePublicationService,
  publicationAdminAllowed,
  publicationError,
  requireSameOrigin,
} from '../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';

function adminSessionConfigured() {
  const credential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const sessionSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  return typeof credential === 'string' && credential.length >= 32 &&
    typeof sessionSecret === 'string' && sessionSecret.length >= 32 &&
    credential !== sessionSecret && credential !== process.env.M2M_API_KEY && credential !== process.env.SIDECAR_ADMIN_SECRET;
}

function adminError(status, code, message) {
  return Response.json({ ok: false, error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function requireAdmin(request) {
  if (!adminSessionConfigured()) return adminError(503, 'ADMIN_SESSION_NOT_CONFIGURED', 'Administrative publication authentication is not configured.');
  if (!publicationAdminAllowed(request)) return adminError(401, 'ADMIN_SESSION_REQUIRED', 'A valid ACSM administrator session is required.');
  return null;
}

export async function GET(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const cpsId = new URL(request.url).searchParams.get('cpsId');
    const result = await createDataSpacePublicationService().status(cpsId);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = publicationError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const denied = requireAdmin(request);
    if (denied) return denied;
    const input = await request.json();
    if (input?.confirmed !== true) return adminError(400, 'PUBLICATION_CONFIRMATION_REQUIRED', 'Explicit confirmation is required before publication.');
    const result = await createDataSpacePublicationService().publish(input);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = publicationError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
