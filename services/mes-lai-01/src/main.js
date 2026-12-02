import http from 'node:http';
import { createMesHandler } from './handler.js';

const host = String(process.env.MES_LAI_01_HOST || '127.0.0.1').trim();
const port = Number.parseInt(process.env.MES_LAI_01_PORT || '3104', 10);
if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host.toLowerCase())) throw new Error('MES-LAI-01 host is not supported.');
if (port !== 3104) throw new Error('MES-LAI-01 must use port 3104.');

http.createServer(createMesHandler()).listen(port, host, () => {
  console.log(`MES-LAI-01 read-only API listening on http://${host}:${port}`);
});
