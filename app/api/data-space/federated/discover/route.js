import { createDataSpaceFederatedAccessService, federatedAccessError } from '../../../../../lib/acsm/dataSpaceFederatedAccess.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const cpsId = new URL(request.url).searchParams.get('cpsId');
    const asset = await createDataSpaceFederatedAccessService().discover(cpsId);
    return Response.json({ registered: Boolean(asset), asset }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
