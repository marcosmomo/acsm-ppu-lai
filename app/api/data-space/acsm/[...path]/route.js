import { authorizeAcsmDataSpace, errorResponse, queryAcsmDataSpace } from '../../../../../lib/acsm/dataSpaceQuery.mjs';
import { createAcsmDataSpaceOpenApi } from '../../../../../lib/acsm/dataSpaceOpenApi.mjs';
import { getAcsmDataSpaceMongo } from '../../../../../lib/acsm/dataSpaceMongo.mjs';

const json = (body, status = 200, extraHeaders = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } });

export async function GET(request, context) {
  try {
    authorizeAcsmDataSpace(request.headers, process.env.ACSM_DATA_SPACE_QUERY_TOKEN);
    const path = (await context.params).path.join('/');
    if (path === 'openapi.json') return json(createAcsmDataSpaceOpenApi());
    const { db } = await getAcsmDataSpaceMongo();
    return json(await queryAcsmDataSpace({ db, resourcePath: path, url: request.url }));
  } catch (error) {
    const response = errorResponse(error);
    const headers = response.status === 401 ? { 'WWW-Authenticate': 'Bearer realm="acsm-data-space"' } : {};
    return json(response.body, response.status, headers);
  }
}

const rejectWrite = () => json({ apiVersion: '1.0', error: { code: 'METHOD_NOT_ALLOWED', message: 'This API is read-only.' } }, 405, { Allow: 'GET' });
export const POST = rejectWrite;
export const PUT = rejectWrite;
export const PATCH = rejectWrite;
export const DELETE = rejectWrite;
