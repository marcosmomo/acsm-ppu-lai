import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const ALLOWED_PARAMETERS = new Set(['from', 'to', 'recordType', 'topic', 'cursor', 'order', 'limit']);
const ALLOWED_RECORD_TYPES = new Set(['telemetry', 'oee', 'health', 'operational_state']);

const jsonError = (status, code, message) => NextResponse.json(
  { error: { code, message } },
  { status, headers: { 'Cache-Control': 'no-store' } }
);

export async function GET(request) {
  const incoming = new URL(request.url);
  for (const key of incoming.searchParams.keys()) {
    if (!ALLOWED_PARAMETERS.has(key)) return jsonError(400, 'UNSUPPORTED_PARAMETER', `${key} is not supported.`);
    if (incoming.searchParams.getAll(key).length !== 1) return jsonError(400, 'INVALID_PARAMETER', `${key} must be provided once.`);
  }

  const recordType = incoming.searchParams.get('recordType');
  if (recordType && !ALLOWED_RECORD_TYPES.has(recordType)) {
    return jsonError(400, 'INVALID_RECORD_TYPE', 'Unsupported operational record type.');
  }
  const limit = Number(incoming.searchParams.get('limit') || 100);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return jsonError(400, 'INVALID_LIMIT', 'limit must be between 1 and 100.');
  }

  const baseUrl = String(process.env.CPSLAI1_QUERY_API_URL || 'http://127.0.0.1:3101').replace(/\/$/, '');
  let target;
  try {
    target = new URL(`${baseUrl}/api/v1/operational`);
  } catch {
    return jsonError(503, 'QUERY_API_CONFIGURATION_INVALID', 'Historical Analytics is not configured.');
  }
  for (const [key, value] of incoming.searchParams.entries()) target.searchParams.set(key, value);

  const headers = { Accept: 'application/json' };
  const token = process.env.CPSLAI1_QUERY_API_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const response = await fetch(target, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      return jsonError(
        response.status === 401 ? 503 : response.status,
        response.status === 401 ? 'QUERY_API_AUTHENTICATION_UNAVAILABLE' : body?.error?.code || 'QUERY_API_ERROR',
        response.status === 401 ? 'Historical Analytics authentication is unavailable.' : body?.error?.message || 'Historical query failed.'
      );
    }
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return jsonError(503, 'QUERY_API_UNAVAILABLE', 'Historical Analytics Query API is unavailable.');
  }
}
