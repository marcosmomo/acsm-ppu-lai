import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createCpsLai1EvidenceRecorder, CPS_LAI_01_EVIDENCE_TAGS } from './cps-lai-01-evidence-recorder-core.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((item) => {
  const index = item.indexOf('=');
  return index < 0 ? [item.replace(/^--/, ''), true] : [item.slice(2, index), item.slice(index + 1)];
}));
const runId = String(args['run-id'] || '').trim();
const endpoint = String(args.endpoint || process.env.OPCUA_ENDPOINT || '').trim();
const outputDir = path.resolve(String(args['output-dir'] || process.env.CPS_LAI_01_EVIDENCE_DIR || ''));
const writesEnabled = String(process.env.ALLOW_OPCUA_WRITES || 'false').trim().toLowerCase();
if (writesEnabled !== 'false') throw new Error('ALLOW_OPCUA_WRITES must be exactly false.');
if (!runId) throw new Error('--run-id is required.');
if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(runId)) {
  throw new Error('--run-id may contain only letters, numbers, dot, underscore or hyphen.');
}
if (!endpoint) throw new Error('--endpoint or OPCUA_ENDPOINT is required.');
if (!path.isAbsolute(String(args['output-dir'] || process.env.CPS_LAI_01_EVIDENCE_DIR || ''))) {
  throw new Error('An absolute --output-dir or CPS_LAI_01_EVIDENCE_DIR is required.');
}

fs.mkdirSync(outputDir, { recursive: true });
const outputFile = path.join(outputDir, `cpslai1-physical-evidence-${runId}.jsonl`);
const handle = fs.openSync(outputFile, 'wx');
const recorder = createCpsLai1EvidenceRecorder({ runId, writeLine: (line) => {
  fs.writeSync(handle, line, null, 'utf8');
  fs.fsyncSync(handle);
} });

let client;
let session;
let subscription;
let stopping = false;
const stop = async (reason) => {
  if (stopping) return;
  stopping = true;
  await recorder.stop(reason).catch(() => {});
  await subscription?.terminate().catch(() => {});
  await session?.close().catch(() => {});
  await client?.disconnect().catch(() => {});
  fs.closeSync(handle);
  process.stdout.write(`Capture ended: ${outputFile}\n`);
};

try {
  const opcua = await import('node-opcua');
  const securityModeName = String(process.env.OPCUA_SECURITY_MODE || 'None');
  const securityPolicyName = String(process.env.OPCUA_SECURITY_POLICY || 'None');
  const securityMode = opcua.MessageSecurityMode[securityModeName];
  const securityPolicy = opcua.SecurityPolicy[securityPolicyName];
  if (securityMode === undefined || securityPolicy === undefined) throw new Error('Invalid OPC UA security mode or policy.');
  client = opcua.OPCUAClient.create({
    applicationName: `cpslai1-evidence-${runId}`, securityMode, securityPolicy,
    endpointMustExist: false, keepSessionAlive: true,
    connectionStrategy: { initialDelay: 1000, maxDelay: 5000, maxRetry: 3 },
  });
  await recorder.start({ endpoint, accessMode: 'READ_ONLY', outputFile });
  await client.connect(endpoint);
  const identity = process.env.OPCUA_USERNAME
    ? { userName: process.env.OPCUA_USERNAME, password: process.env.OPCUA_PASSWORD || '' }
    : undefined;
  session = await client.createSession(identity);
  subscription = opcua.ClientSubscription.create(session, {
    requestedPublishingInterval: 250, requestedLifetimeCount: 240,
    requestedMaxKeepAliveCount: 20, maxNotificationsPerPublish: 100,
    publishingEnabled: true, priority: 1,
  });
  for (const tag of CPS_LAI_01_EVIDENCE_TAGS) {
    const monitored = opcua.ClientMonitoredItem.create(
      subscription,
      { nodeId: tag.nodeId, attributeId: opcua.AttributeIds.Value },
      { samplingInterval: 100, discardOldest: true, queueSize: 100 },
      opcua.TimestampsToReturn.Both,
    );
    monitored.on('changed', (dataValue) => void recorder.accept({
      nodeId: tag.nodeId,
      value: dataValue.value?.value,
      statusCode: dataValue.statusCode?.toString() || 'Unknown',
      sourceTimestamp: dataValue.sourceTimestamp,
      serverTimestamp: dataValue.serverTimestamp,
    }).catch((error) => process.stderr.write(`${error.message}\n`)));
  }
  process.stdout.write(`Read-only capture started: runId=${runId} file=${outputFile}\n`);
  process.stdout.write('Press Ctrl+C to stop. No MQTT or OPC UA write operations are used.\n');
  process.once('SIGINT', () => void stop('operator_sigint'));
  process.once('SIGTERM', () => void stop('process_sigterm'));
} catch (error) {
  await stop('startup_failure');
  throw error;
}
