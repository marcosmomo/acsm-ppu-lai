import { createDataSpaceFederatedAccessService, federatedAccessError } from '../../../../../lib/acsm/dataSpaceFederatedAccess.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const results = await createDataSpaceFederatedAccessService().searchCps({
      q: params.get('q') || '',
      federationId: params.get('federationId') || '',
      status: params.get('status') || 'available',
    });
    const federations = [...new Map(results
      .filter((asset) => asset.federation?.id)
      .map((asset) => [asset.federation.id, { id: asset.federation.id, name: asset.federation.name || asset.federation.id }])).values()]
      .sort((left, right) => left.name.localeCompare(right.name));
    return Response.json({ results, federations }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = federatedAccessError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
