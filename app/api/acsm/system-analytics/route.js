import { NextResponse } from 'next/server';
import { resolveSystemAnalyticsSource } from '../../../../lib/acsm/systemAnalyticsSource.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const source = resolveSystemAnalyticsSource();
  if (source !== 'backend') {
    return NextResponse.json({ ok: false, error: 'backend_analytics_not_selected' }, { status: 409 });
  }
  const baseUrl = String(process.env.ACSM_SYSTEM_ANALYTICS_API_URL || '').trim().replace(/\/$/, '');
  if (!baseUrl) return NextResponse.json({ ok: false, error: 'backend_analytics_url_missing' }, { status: 503 });
  const token = String(process.env.ACSM_SYSTEM_ANALYTICS_API_TOKEN || '').trim();
  try {
    const response = await fetch(`${baseUrl}/api/v1/system-analytics`, {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) {
      return NextResponse.json({ ok: false, error: body?.error || 'backend_analytics_unavailable' }, { status: response.status || 503 });
    }
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, error: 'backend_analytics_unavailable' }, { status: 503 });
  }
}
