import { getPublicationPreview, publicationError } from '../../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const cpsId = new URL(request.url).searchParams.get('cpsId');
    const preview = await getPublicationPreview(cpsId);
    return Response.json(preview, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const result = publicationError(error);
    return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
  }
}
