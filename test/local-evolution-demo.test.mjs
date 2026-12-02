import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { assessLocalEvolutionDemoAccess, createLocalEvolutionDemo } from '../lib/evolution/localEvolutionDemo.mjs';

const temporaryRoots = new Set();
const tempRoot = () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acsm-local-evolution-demo-'));
  temporaryRoots.add(directory);
  return directory;
};
test.afterEach(() => {
  for (const directory of temporaryRoots) fs.rmSync(directory, { recursive: true, force: true });
  temporaryRoots.clear();
});

test('local Evolution demo is loopback-only, opt-in and refuses production or observer-on states', () => {
  const requestUrl = 'http://localhost:3000/api/acsm/evolution-local-demo';
  const base = { enabled: 'true', nodeEnv: 'development', observerEnabled: 'false', requestUrl };
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, enabled: undefined }).code, 'LOCAL_EVOLUTION_DEMO_DISABLED');
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, nodeEnv: 'production' }).code, 'LOCAL_EVOLUTION_DEMO_FORBIDDEN_IN_PRODUCTION');
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, observerEnabled: 'true' }).code, 'OPERATIONAL_EVOLUTION_OBSERVER_MUST_REMAIN_DISABLED');
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, requestUrl: 'http://192.168.1.10:3000/api' }).code, 'LOCAL_EVOLUTION_DEMO_LOOPBACK_ONLY');
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, write: true, origin: 'http://127.0.0.1:3000' }).code,
    'LOCAL_EVOLUTION_DEMO_SAME_ORIGIN_REQUIRED');
  assert.equal(assessLocalEvolutionDemoAccess({ ...base, write: true, origin: requestUrl.replace('/api/acsm/evolution-local-demo', '') }).allowed, true);
});

test('all three CPS complete isolated V1 → Return V2 → Return V3, with retries and no operational Store access', async () => {
  const root = tempRoot();
  const governancePath = path.join(root, 'protected', 'governance.json');
  const operationalEvolutionPath = path.join(root, 'protected', 'operational-evolution.json');
  fs.mkdirSync(path.dirname(governancePath), { recursive: true });
  fs.writeFileSync(governancePath, '{"profiles":{}}\n');
  fs.writeFileSync(operationalEvolutionPath, '{"operational":"unchanged"}\n');
  const governanceBefore = fs.readFileSync(governancePath);
  const operationalEvolutionBefore = fs.readFileSync(operationalEvolutionPath);
  const demo = createLocalEvolutionDemo({
    rootDir: path.join(root, 'demo-only'), projectRoot: process.cwd(), enabled: 'true', nodeEnv: 'development', observerEnabled: 'false',
    governanceStorePath: governancePath, operationalEvolutionStorePath: operationalEvolutionPath,
  });
  assert.equal((await demo.history('cpslai2')).phase, 'V1_REQUIRED');
  assert.equal(fs.existsSync(path.join(root, 'demo-only')), false, 'view-only history must not create Store or archive files');

  for (const cpsId of ['cpslai1', 'cpslai2', 'cpslai3']) {
    await assert.rejects(demo.act({ cpsId, action: 'return-v2' }), { code: 'LOCAL_EVOLUTION_DEMO_SEQUENCE_CONFLICT' });
    const v1 = await demo.act({ cpsId, action: 'initialize-v1' });
    assert.equal(v1.result.status, 'BASELINE');
    assert.equal(v1.history.demoOnly, true);
    assert.equal(v1.history.physicalImplementationEvidence, false);
    const repeatedV1 = await demo.act({ cpsId, action: 'initialize-v1' });
    assert.equal(repeatedV1.result.duplicate, true);

    const v2 = await demo.act({ cpsId, action: 'return-v2' });
    assert.equal(v2.result.status, 'CHANGED');
    assert.deepEqual(v2.result.differences.map((item) => item.type), ['ADDED']);
    const repeatedV2 = await demo.act({ cpsId, action: 'return-v2' });
    assert.equal(repeatedV2.result.duplicate, true);

    const v3 = await demo.act({ cpsId, action: 'return-v3' });
    assert.equal(v3.result.status, 'CHANGED');
    assert.deepEqual(v3.result.differences.map((item) => item.type), ['REMOVED']);
    const repeatedV3 = await demo.act({ cpsId, action: 'return-v3' });
    assert.equal(repeatedV3.result.duplicate, true);
    assert.equal(v3.history.phase, 'COMPLETE');
    assert.deepEqual(v3.history.observations.map((item) => item.observationType), ['PLUG', 'RETURN', 'RETURN']);
    assert.deepEqual(v3.history.observations.map((item) => item.aasReference.revision), ['1', '2', '3']);
    assert.equal(new Set(v3.history.observations.map((item) => item.evolutionEventId)).size, 3);
    assert(v3.history.observations.every((item) => item.profileId === v3.history.identity.profileId));
  }

  const demoStorePath = path.join(root, 'demo-only', 'evolution-store.json');
  const archivePath = path.join(root, 'demo-only', 'aas-archive');
  assert.equal(fs.existsSync(demoStorePath), true);
  assert.equal(fs.readdirSync(archivePath, { recursive: true }).filter((entry) => String(entry).endsWith('.aas')).length, 9);
  assert.deepEqual(fs.readFileSync(governancePath), governanceBefore);
  assert.deepEqual(fs.readFileSync(operationalEvolutionPath), operationalEvolutionBefore);
});

test('demo Store path cannot overlap the governance or operational Evolution Store', () => {
  const root = tempRoot();
  const operationalPath = path.join(root, 'shared', 'evolution-store.json');
  assert.throws(() => createLocalEvolutionDemo({
    rootDir: path.join(root, 'shared'), projectRoot: process.cwd(), enabled: 'true', nodeEnv: 'development', observerEnabled: 'false',
    governanceStorePath: path.join(root, 'governance.json'), operationalEvolutionStorePath: operationalPath,
  }), { code: 'LOCAL_EVOLUTION_DEMO_STORE_PATH_CONFLICT' });
});

test('demo service is disabled by default and page actions stay separate from operational Plug Phase', async () => {
  const root = tempRoot();
  assert.throws(() => createLocalEvolutionDemo({
    rootDir: path.join(root, 'demo'), projectRoot: process.cwd(), enabled: undefined,
    nodeEnv: 'development', observerEnabled: 'false',
  }), { code: 'LOCAL_EVOLUTION_DEMO_DISABLED' });
  const page = fs.readFileSync(path.join(process.cwd(), 'app', 'experiments', 'evolution-v1-v3', 'EvolutionDemo.js'), 'utf8');
  const route = fs.readFileSync(path.join(process.cwd(), 'app', 'api', 'acsm', 'evolution-local-demo', 'route.js'), 'utf8');
  for (const label of ['Initialize V1', 'Return with V2', 'Return with V3', 'View Evolution History']) assert(page.includes(label));
  assert.match(page, /LOCAL ONLY/);
  assert.doesNotMatch(route, /ppuOutboxRepository|publishPendingPpuEvents|governancePermitsPlay|api\/acsm\/(plug|play)/);
});

test('optional human demo confirmation uses its own append-only journal and conflicts on changed decisions', async () => {
  const root = tempRoot();
  const priorFlag = process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
  process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED = 'true';
  try {
    const demo = createLocalEvolutionDemo({
      rootDir: path.join(root, 'demo-only'), projectRoot: process.cwd(), enabled: 'true',
      nodeEnv: 'development', observerEnabled: 'false', governanceStorePath: path.join(root, 'governance.json'),
    });
    const cpsId = 'cpslai1';
    await demo.act({ cpsId, action: 'initialize-v1' });
    await demo.act({ cpsId, action: 'return-v2' });
    const final = await demo.act({ cpsId, action: 'return-v3' });
    const target = final.history.observations[2];
    const recorded = await demo.reconfirm({ cpsId, evolutionEventId: target.evolutionEventId, decision: 'RECONFIRMED' });
    assert.equal(recorded.record.author.id, 'human-operator');
    assert.equal(recorded.record.author.authenticated, false);
    assert.equal(recorded.record.kind, 'EVOLUTION_RECONFIRMATION');
    assert.equal(recorded.history.reconfirmations[target.evolutionEventId].length, 1);
    const duplicate = await demo.reconfirm({ cpsId, evolutionEventId: target.evolutionEventId, decision: 'RECONFIRMED' });
    assert.equal(duplicate.duplicate, true);
    await assert.rejects(demo.reconfirm({ cpsId, evolutionEventId: target.evolutionEventId, decision: 'NOT_RECONFIRMED' }),
      { code: 'EVOLUTION_RECONFIRMATION_DECISION_CONFLICT' });
    assert.equal(fs.existsSync(path.join(root, 'demo-only', 'evolution-reconfirmations.json')), true);
    assert.equal(fs.existsSync(path.join(root, 'governance.json')), false);
  } finally {
    if (priorFlag === undefined) delete process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED;
    else process.env.ACSM_EVOLUTION_RECONFIRMATION_DEMO_ENABLED = priorFlag;
  }
});
