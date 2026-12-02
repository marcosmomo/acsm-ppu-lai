import { createConsumerRegistrationService, consumerRegistrationError } from '../../../../lib/acsm/consumerRegistration.mjs';
import { publicationAdminAllowed, requireSameOrigin } from '../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
function requireAdmin(request) {
  return process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET && publicationAdminAllowed(request)
    ? null : reply({ ok: false, error: { code: 'ADMIN_SESSION_REQUIRED', message: 'A valid ACSM administrator session is required.' } }, 401);
}

export async function GET(request) {
  const denied = requireAdmin(request); if (denied) return denied;
  try {
    const service = createConsumerRegistrationService();
    const result = new URL(request.url).searchParams.get('configuration') === 'true' ? service.configuration() : await service.status();
    return reply({ ok: true, ...result });
  } catch (error) { const result = consumerRegistrationError(error); return reply(result.body, result.status); }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const denied = requireAdmin(request); if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (body?.confirmed !== true) return reply({ ok: false, error: { code: 'CONSUMER_REGISTRATION_CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required.' } }, 400);
    return reply({ ok: true, ...await createConsumerRegistrationService().register() });
  } catch (error) { const result = consumerRegistrationError(error); return reply(result.body, result.status); }
}
