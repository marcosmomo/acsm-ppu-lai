import { createDataSpaceFederatedAccessService, federatedAccessError } from '../../../../../../lib/acsm/dataSpaceFederatedAccess.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  try {
    const { resource } = await context.params;
    const params = new URL(request.url).searchParams;
    const data = await createDataSpaceFederatedAccessService().consume(request, params.get('cpsId'), resource, params.get('selectionId') || '', params.get('consumerIdentity') || 'acsm-ppu-lai');
    return Response.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
