import { createDataSpaceFederatedAccessService, federatedAccessError } from '../../../../../lib/acsm/dataSpaceFederatedAccess.mjs';
import { requireSameOrigin } from '../../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const contract = await createDataSpaceFederatedAccessService().agreementStatus(request, params.get('cpsId'), params.get('selectionId') || '', params.get('consumerIdentity') || 'acsm-ppu-lai');
    return Response.json({ contract }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => null);
    if (!body?.confirmed) return Response.json({ ok: false, error: { code: 'NEGOTIATION_CONFIRMATION_REQUIRED', message: 'Explicit contract negotiation confirmation is required.' } }, { status: 400 });
    const contract = await createDataSpaceFederatedAccessService().negotiate(request, body.cpsId, body.selectionId || '', {
      purpose: body.purpose,
      resources: body.resources,
      accepted: body.accepted === true,
      consumerIdentity: body.consumerIdentity,
    });
    return Response.json({ ok: true, contract }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
