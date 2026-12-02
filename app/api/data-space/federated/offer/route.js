import { createDataSpaceFederatedAccessService, federatedAccessError } from '../../../../../lib/acsm/dataSpaceFederatedAccess.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const assetId = new URL(request.url).searchParams.get('assetId');
    const offer = await createDataSpaceFederatedAccessService().contractOffer(assetId);
    return Response.json({ offer }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
