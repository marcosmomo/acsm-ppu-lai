import { createExternalConsumerRegistrationService, externalConsumerRegistrationError } from '../../../../lib/acsm/externalConsumerRegistration.mjs';
import { publicationAdminAllowed, requireSameOrigin } from '../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
function requireAdmin(request) {
  return process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET && publicationAdminAllowed(request)
    ? null : reply({ ok: false, error: { code: 'ADMIN_SESSION_REQUIRED', message: 'A valid ACSM administrator session is required.' } }, 401);
}

export async function GET(request) {
  try {
    const denied = requireAdmin(request); if (denied) return denied;
    const service = createExternalConsumerRegistrationService();
    const configuration = service.configuration();
    if (new URL(request.url).searchParams.get('reconcile') !== 'true') return reply({ ok: true, ...configuration });
    const reconciliation = await service.status({ equipmentSlug: configuration.suggested.equipmentSlug, consumerType: configuration.suggested.consumerType });
    return reply({ ok: true, ...configuration, ...reconciliation });
  } catch (error) {
    const result = externalConsumerRegistrationError(error); return reply(result.body, result.status);
  }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const denied = requireAdmin(request); if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (body?.confirmed !== true) return reply({ ok: false, error: { code: 'EXTERNAL_CONSUMER_CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required.' } }, 400);
    const service = createExternalConsumerRegistrationService();
    return reply({ ok: true, ...await service.register(body) });
  } catch (error) { const result = externalConsumerRegistrationError(error); return reply(result.body, result.status); }
}
