import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildLocalCognitiveProvenance } from '../lib/hcm/cognitiveProvenance.mjs';
import { projectSystemicHcmKnowledge } from '../lib/hcm/systemicKnowledge.mjs';
import {
  listSystemicHcmKnowledge,
  upsertSystemicHcmProjection,
} from '../services/memory/systemicHcmMemoryService.mjs';

const originalStore = process.env.HCM_STORE_PATH;

const evidenceWindow = (cpsId, suffix, from, to) => ({
  classification: 'SYNTHETIC',
  source: `${cpsId} isolated HCM validation fixture`,
  reference: `${cpsId} ${suffix} synthetic evidence window`,
  scenario: `${cpsId}-${suffix}-isolated-validation`,
  interval: { from, to },
});

test('CPS-LAI-02/03 reuse local HCM, remain isolated and consolidate safely', async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-local-lai23-'));
  context.after(() => {
    if (originalStore === undefined) delete process.env.HCM_STORE_PATH;
    else process.env.HCM_STORE_PATH = originalStore;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const localFile = path.join(directory, 'local.json');
  const systemicFile = path.join(directory, 'systemic.json');
  process.env.HCM_STORE_PATH = localFile;
  const local = await import(`../services/memory/cognitiveEpisodicMemoryService.js?lai23=${Date.now()}`);
  const created = [];

  for (const cpsId of ['cpslai2', 'cpslai3']) {
    const evidenceReference = {
      classification: 'SYNTHETIC',
      source: `${cpsId} isolated cognitive fixture`,
      reference: `${cpsId} synthetic source evidence`,
      scenario: `${cpsId}-local-hcm-validation`,
    };
    const provenance = buildLocalCognitiveProvenance({
      timestamp: '2026-10-23T12:00:00.000Z',
      modelVersion: `${cpsId}-test-model-v1`,
      sourceMetadata: { latestOeeProvenance: evidenceReference },
      learning: { confidence: 0.8 },
      reasoning: { confidence: 0.75 },
      prediction: { confidence: 0.7 },
      recommendation: { confidence: 0.65 },
    }, { cpsId });
    const opened = local.openEpisode({
      trigger: 'local_recommendation',
      targetCps: cpsId,
      source: 'cps',
      recommendation: 'Review persisted synthetic evidence.',
      contextSnapshot: { cpsId, evidenceReferences: [evidenceReference], scenario: 'SYNTHETIC' },
    });
    const episodeId = opened.episode.episodeId;
    const registered = local.registerKnowledgeItem({
      cpsId,
      source: 'level1',
      originalKnowledge: {
        learning: { state: 'stable_operation', provenance: provenance.learning },
        reasoning: { dominantLoss: 'performance', provenance: provenance.reasoning },
        prediction: { trend: 'stable', provenance: provenance.prediction },
        recommendation: { action: 'INVESTIGATE_PERFORMANCE_LOSS', provenance: provenance.recommendation },
        provenance: {
          classification: 'INFERRED',
          origin: `${cpsId}-cognitive-layer`,
          evidenceReferences: [evidenceReference],
        },
      },
    });
    const knowledgeId = registered.knowledgeItem.knowledgeId;
    const associated = local.associateKnowledgeItem(knowledgeId, { episodeId });
    assert.equal(associated.knowledgeItem.episodeId, episodeId);

    const observation = local.registerEvent({
      episodeId,
      source: 'cps',
      eventType: 'human_observation',
      observedBy: `${cpsId}-operator`,
      content: { observation: 'Synthetic validation observation.' },
    });
    assert.equal(observation.event.content.provenance.classification, 'HUMAN');
    assert.equal(observation.event.content.contributor.trust, 'DECLARED');
    const decision = local.registerDecision({
      episodeId,
      targetCps: cpsId,
      decisionType: 'human',
      decidedBy: `${cpsId}-operator`,
      action: 'observe',
      rationale: 'Validate only the persisted synthetic evidence.',
    });
    assert.equal(decision.decision.provenance.classification, 'HUMAN');
    local.registerEvent({
      episodeId,
      source: 'cps',
      eventType: 'feedback',
      contributionType: 'human',
      contributedBy: `${cpsId}-operator`,
      content: { feedback: 'Synthetic validation feedback.' },
    });
    local.registerEffectiveness({
      episodeId,
      beforeMetrics: { oee: 0.6 },
      afterMetrics: { oee: 0.61 },
      evidenceProvenance: {
        before: evidenceWindow(cpsId, 'before', '2026-10-23T12:00:00.000Z', '2026-10-23T12:05:00.000Z'),
        after: evidenceWindow(cpsId, 'after', '2026-10-23T12:05:00.000Z', '2026-10-23T12:10:00.000Z'),
      },
      notes: 'Isolated synthetic test; not physical evidence.',
    });
    created.push({ cpsId, episodeId, knowledgeId });
  }

  const unassociated = local.registerKnowledgeItem({
    cpsId: 'cpslai2', source: 'level1', originalKnowledge: { learning: { state: 'cross-link-guard' } },
  }).knowledgeItem;
  const crossTargetEpisodeId = local.openEpisode({
    trigger: 'local_recommendation',
    targetCps: 'cpslai3',
    recommendation: 'Exercise only the cross-CPS association guard.',
    contextSnapshot: { cpsId: 'cpslai3', scenario: 'SYNTHETIC' },
  }).episode.episodeId;
  assert.throws(
    () => local.associateKnowledgeItem(unassociated.knowledgeId, { episodeId: crossTargetEpisodeId }),
    (error) => error.status === 409 && /same CPS/.test(error.message)
  );

  for (const identity of created) {
    const episode = local.getEpisode(identity.episodeId);
    const knowledgeItem = episode.knowledgeItems.find((item) => item.knowledgeId === identity.knowledgeId);
    assert.equal(episode.status, 'closed');
    assert.equal(episode.targetCps, identity.cpsId);
    assert.equal(knowledgeItem.cpsId, identity.cpsId);
    assert.ok(episode.effectiveness.every((item) =>
      item.evidenceProvenance.before.classification === 'SYNTHETIC' &&
      item.evidenceProvenance.after.classification === 'SYNTHETIC'
    ));
    const projection = projectSystemicHcmKnowledge({ episode, knowledgeItem });
    assert.deepEqual(projection.identity, identity);
    assert.equal(projection.provenance.classification, 'INFERRED');
    const first = upsertSystemicHcmProjection(projection, { file: systemicFile });
    const duplicate = upsertSystemicHcmProjection(projection, { file: systemicFile });
    assert.equal(first.created, true);
    assert.equal(duplicate.changed, false);
    assert.equal(duplicate.record.revision, 1);
  }

  const restartedLocal = await import(`../services/memory/cognitiveEpisodicMemoryService.js?restart=${Date.now()}`);
  for (const identity of created) {
    const recovered = restartedLocal.getEpisode(identity.episodeId);
    assert.equal(recovered.targetCps, identity.cpsId);
    assert.equal(recovered.knowledgeItems[0].episodeId, identity.episodeId);
  }
  assert.deepEqual(
    listSystemicHcmKnowledge({ cpsId: 'all', file: systemicFile }).map((record) => record.identity.cpsId).sort(),
    ['cpslai2', 'cpslai3']
  );
});
