import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Physical Recommendation v1 retained MQTT output is wired through SSE, context, and Analytics', async () => {
  const [service, gateway, client, context, panel, styles] = await Promise.all([
    read('services/cps-lai-01-cognitive/index.js'),
    read('app/api/acsm/mqtt/stream/route.js'),
    read('lib/acsm/backendMqttClient.mjs'),
    read('context/CPSContext.js'),
    read('components/CpsLai1PhysicalAnalytics.js'),
    read('components/CpsLai1PhysicalAnalytics.module.css'),
  ]);
  assert.match(service, /physicalRecommendationEnabled: enabled\(env\.CPSLAI1_PHYSICAL_RECOMMENDATION_ENABLED\)/);
  assert.match(service, /client\.publish\(PHYSICAL_RECOMMENDATION_TOPIC, JSON\.stringify\(envelope\), \{ qos: 1, retain: true \}/);
  assert.match(gateway, /'acsm\/cpslai1\/recommendation'/);
  assert.match(client, /topicMatches\(filter, packet\.topic\)/);
  assert.match(context, /normalizeTopic\(topic\) === 'acsm\/cpslai1\/recommendation'/);
  assert.match(context, /physicalRecommendation: parsed/);
  assert.match(context, /'acsm\/cpslai1\/recommendation'/);
  assert.match(panel, /data-testid="cpslai1-physical-recommendation"/);
  assert.match(panel, /analytics\?\.physicalRecommendation/);
  for (const label of ['Recommendation Status', 'Suggested Action', 'Rationale', 'Supporting Evidence', 'Learning Model Version', 'Reasoning Reference', 'Prediction Reference', 'Human Review Requirement', 'Last Recommendation']) assert.match(panel, new RegExp(label));
  assert.doesNotMatch(`${service}\n${panel}`, /cpslai1\/cmd|writeSingleNode|OPCUA.*write/i);
  assert.ok(styles.includes('panel'));
});
