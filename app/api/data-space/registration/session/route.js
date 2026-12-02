import {
  createDataSpaceAdminSession,
  DATA_SPACE_ADMIN_SESSION_TTL_SECONDS,
  publicationAdminAllowed,
  publicationError,
  requireSameOrigin,
  validateDataSpaceAdminCredential,
} from '../../../../../lib/acsm/dataSpacePublication.mjs';

export const dynamic = 'force-dynamic';

const failures = new Map();
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function response(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function authConfigured() {
  const credential = process.env.ACSM_DATA_SPACE_ADMIN_CREDENTIAL;
  const sessionSecret = process.env.ACSM_DATA_SPACE_ADMIN_SESSION_SECRET;
  return typeof credential === 'string' && credential.length >= 32 &&
    typeof sessionSecret === 'string' && sessionSecret.length >= 32 && credential !== sessionSecret &&
    credential !== process.env.M2M_API_KEY && credential !== process.env.SIDECAR_ADMIN_SECRET;
}

function cookieAttributes(request, maxAge) {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const secure = new URL(request.url).protocol === 'https:' || forwardedProto === 'https';
  return `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function clientBucket(request) {
  const address = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  return address.slice(0, 128);
}

function pruneFailures(now) {
  for (const [key, entry] of failures) if (entry.expiresAt <= now) failures.delete(key);
  while (failures.size > 5000) failures.delete(failures.keys().next().value);
}

export async function GET(request) {
  if (!authConfigured()) return response({ authenticated: false, error: { code: 'ADMIN_SESSION_NOT_CONFIGURED', message: 'Administrative publication authentication is not configured.' } }, 503);
  if (!publicationAdminAllowed(request)) return response({ authenticated: false }, 401);
  return response({ authenticated: true });
}

export async function POST(request) {
  try {
    requireSameOrigin(request);
    const now = Date.now();
    pruneFailures(now);
    const bucket = clientBucket(request);
    const current = failures.get(bucket);
    if (current?.count >= MAX_FAILURES && current.expiresAt > now) {
      return response({ ok: false, error: { code: 'ADMIN_LOGIN_RATE_LIMITED', message: 'Too many unsuccessful attempts. Try again later.' } }, 429, { 'Retry-After': String(Math.ceil((current.expiresAt - now) / 1000)) });
    }

    let input;
    try { input = await request.json(); } catch { return response({ ok: false, error: { code: 'INVALID_JSON', message: 'A JSON request body is required.' } }, 400); }
    const verification = validateDataSpaceAdminCredential(input?.credential);
    if (!verification.configured) return response({ ok: false, error: { code: 'ADMIN_CREDENTIAL_NOT_CONFIGURED', message: 'Administrative publication authentication is not configured.' } }, 503);
    if (!verification.valid) {
      failures.set(bucket, { count: (current?.count || 0) + 1, expiresAt: current?.expiresAt > now ? current.expiresAt : now + FAILURE_WINDOW_MS });
      return response({ ok: false, error: { code: 'ADMIN_CREDENTIAL_INVALID', message: 'Administrative credential is invalid.' } }, 401);
    }

    failures.delete(bucket);
    const session = createDataSpaceAdminSession(process.env, now);
    const headers = {
      'Set-Cookie': `acsm_admin_session=${session.value}; ${cookieAttributes(request, DATA_SPACE_ADMIN_SESSION_TTL_SECONDS)}`,
    };
    return response({ ok: true, authenticated: true, expiresAt: new Date(session.expiresAt * 1000).toISOString() }, 200, headers);
  } catch (error) {
    const result = publicationError(error);
    return response(result.body, result.status);
  }
}

export async function DELETE(request) {
  try { requireSameOrigin(request); }
  catch (error) {
    const result = publicationError(error);
    return response(result.body, result.status);
  }
  return response({ ok: true, authenticated: false }, 200, {
    'Set-Cookie': `acsm_admin_session=; ${cookieAttributes(request, 0)}`,
  });
}
