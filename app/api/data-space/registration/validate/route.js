import { buildPublicationPayload, publicationAdminAllowed, publicationError, requireSameOrigin } from '../../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';

const requiredFields = Object.freeze([
  ['organization', 'Organization'],
  ['federationName', 'Federation'],
  ['federationType', 'Federation Type'],
  ['sidecarEndpoint', 'Sidecar HTTPS Endpoint'],
]);

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const credential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
    const sessionSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
    if (typeof credential !== 'string' || credential.length < 32 || typeof sessionSecret !== 'string' ||
        sessionSecret.length < 32 || credential === sessionSecret || credential === process.env.M2M_API_KEY ||
        credential === process.env.SIDECAR_ADMIN_SECRET) {
      return Response.json({ ok: false, error: { code: 'ADMIN_SESSION_NOT_CONFIGURED', message: 'Administrative publication authentication is not configured.' } }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!publicationAdminAllowed(request)) {
      return Response.json({ ok: false, error: { code: 'ADMIN_SESSION_REQUIRED', message: 'A valid ACSM administrator session is required.' } }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    const input = await request.json();
    const missingFields = requiredFields
      .filter(([name]) => typeof input?.[name] !== 'string' || input[name].trim() === '')
      .map(([name, label]) => ({ name, label }));
    if (missingFields.length) {
      return Response.json({
        ok: false,
        valid: false,
        error: {
          code: 'PUBLICATION_CONFIGURATION_INCOMPLETE',
          message: `Complete the required fields: ${missingFields.map((field) => field.label).join(', ')}.`,
          missingFields,
        },
      }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const payload = await buildPublicationPayload(input);
    const m2mConfigured = typeof process.env.M2M_API_KEY === 'string' && process.env.M2M_API_KEY.trim().length > 0;
    return Response.json({
      valid: true,
      readyToPublish: m2mConfigured,
      payload,
      blockers: m2mConfigured ? [] : [{ code: 'M2M_NOT_CONFIGURED', message: 'M2M publication is not configured on the ACSM server.' }],
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = publicationError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
