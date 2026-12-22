import mqtt from 'mqtt';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const READ_TOPICS = [
  'cpslai1/#', 'cpslai2/#', 'cpslai3/#',
  'acsm/cpslai1/learning', 'acsm/cpslai2/learning', 'acsm/cpslai3/learning',
  'acsm/cpslai1/reasoning',
  'acsm/cpslai1/prediction',
  'acsm/cpslai1/recommendation',
];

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

function jsonError(status, error) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function loadBridgeCredentials() {
  if (process.env.ACSM_LAI_MQTT_USERNAME && process.env.ACSM_LAI_MQTT_PASSWORD) {
    return { username: process.env.ACSM_LAI_MQTT_USERNAME, password: process.env.ACSM_LAI_MQTT_PASSWORD };
  }
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const credentialPath = process.env.ACSM_LAI_MQTT_CREDENTIALS_FILE || path.join(programData, 'ACSM-PPU-LAI', 'mosquitto-lai', 'client-credentials.json');
  try {
    const credentials = JSON.parse(await readFile(credentialPath, 'utf8'));
    const password = credentials?.['acsm-app'];
    if (typeof password !== 'string' || password.length < 32) return null;
    return { username: 'acsm-app', password };
  } catch {
    return null;
  }
}

export async function GET(request) {
  if (!sameOrigin(request)) return jsonError(403, 'same_origin_required');
  if (process.env.ACSM_LAI_MQTT_BRIDGE_ENABLED === 'false') return jsonError(503, 'mqtt_bridge_disabled');
  const url = process.env.ACSM_LAI_MQTT_URL || 'mqtt://127.0.0.1:1883';
  const credentials = await loadBridgeCredentials();
  if (!credentials) return jsonError(503, 'mqtt_bridge_credentials_missing');

  const encoder = new TextEncoder();
  let client;
  let heartbeat;
  let closed = false;
  let controllerRef;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    request.signal.removeEventListener('abort', close);
    if (client) client.end(true);
    try { controllerRef?.close(); } catch { /* stream already cancelled */ }
  };
  const stream = new ReadableStream({
    start(controller) {
      controllerRef = controller;
      const send = (type, body = {}) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`event: mqtt\ndata: ${JSON.stringify({ type, ...body })}\n\n`)); }
        catch { close(); }
      };
      request.signal.addEventListener('abort', close, { once: true });
      heartbeat = setInterval(() => {
        if (!closed) {
          try { controller.enqueue(encoder.encode(': keepalive\n\n')); } catch { close(); }
        }
      }, 15000);
      client = mqtt.connect(url, {
        clientId: `acsm-lai-ui-${randomUUID()}`,
        username: credentials.username,
        password: credentials.password,
        clean: true,
        reconnectPeriod: 3000,
        connectTimeout: 5000,
      });
      client.on('connect', () => client.subscribe(READ_TOPICS, { qos: 1 }, (error) => {
        if (error) send('error', { code: 'mqtt_subscribe_failed' });
        else send('connect');
      }));
      client.on('message', (topic, payload, packet) => {
        if (payload.length > 1048576) return;
        send('message', { topic, payload: payload.toString('utf8'), qos: packet.qos, retain: packet.retain });
      });
      client.on('error', (error) => send('error', { code: error?.code || 'mqtt_connection_failed' }));
      client.on('offline', () => send('offline'));
      client.on('reconnect', () => send('reconnect'));
      client.on('close', () => send('offline'));
    },
    cancel: close,
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
