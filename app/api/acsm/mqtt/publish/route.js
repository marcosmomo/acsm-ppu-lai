export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  const fetchSite = request.headers.get('sec-fetch-site');
  if (!host) return false;
  let hostname;
  try { hostname = new URL(`http://${host}`).hostname.toLowerCase(); }
  catch { return false; }
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname)) return false;
  if (origin && host) {
    try { if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) return false; }
    catch { return false; }
  }
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
}

export async function POST(request) {
  if (!sameOrigin(request)) return Response.json({ error: 'same_origin_required' }, { status: 403 });
  // The initial LAI gateway is intentionally read-only. Physical command topics
  // remain unavailable until a separate authenticated operator policy is approved.
  return Response.json({ error: 'mqtt_publish_disabled' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}
