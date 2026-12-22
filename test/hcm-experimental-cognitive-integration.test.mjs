import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('experimental artifacts become isolated, deduplicated HCM cognitive episodes', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-experimental-'));
  const experimentalStore = path.join(directory, 'experimental.json');
  const operationalStore = path.join(directory, 'operational.json');
  fs.writeFileSync(operationalStore, JSON.stringify({ episodes: [{ episodeId: 'operational-sentinel' }], events: [], decisions: [], effectiveness: [], knowledgeItems: [] }));
  process.env.EXPERIMENTAL_HCM_STORE_PATH = experimentalStore;
  process.env.HCM_STORE_PATH = operationalStore;
  try {
    const service = await import(`../services/memory/experimentalCognitiveMemoryService.mjs?test=${Date.now()}`);
    const first = await service.integrateExperimentalCognitiveEpisodes();
    assert.equal(first.created, 5);
    assert.equal(first.reused, 0);
    const second = await service.integrateExperimentalCognitiveEpisodes();
    assert.equal(second.created, 0);
    assert.equal(second.reused, 5);

    const episodes = service.listExperimentalEpisodes({ limit: 20 });
    assert.equal(episodes.length, 5);
    const historicalEpisodes = episodes.filter((episode) => episode.modality === 'HISTORICAL_REPLAY');
    assert.equal(historicalEpisodes.length, 4);
    for (const episode of historicalEpisodes) {
      const detail = service.getExperimentalEpisode(episode.episodeId);
      for (const capability of ['learning', 'reasoning', 'prediction', 'recommendation']) {
        assert.ok(detail.events.some((event) => event.eventType === capability), `${capability} missing from ${episode.episodeId}`);
      }
      assert.equal(detail.events.filter((event) => event.eventType === 'governance_check').length, 3);
    }
    const historical = episodes.find((episode) => episode.modality === 'HISTORICAL_REPLAY' && episode.contextSnapshot.recommendationId === 'prc1-e7aa5bf90b1f936c');
    const synthetic = episodes.find((episode) => episode.modality === 'SYNTHETIC_TEST');
    assert.ok(historical);
    assert.ok(synthetic);
    assert.equal(historical.contextSnapshot.provenance.evidenceOrigin, 'LIVE_PHYSICAL');
    assert.equal(historical.effectivenessStatus, 'NOT_EVALUATED');
    assert.equal(historical.authorizationStatus, 'NOT_AUTHORIZED');
    assert.equal(historical.executionStatus, 'NOT_EXECUTED');
    assert.equal(synthetic.knowledgeOrigin, 'SYNTHETIC_TEST');

    const syntheticDetail = service.getExperimentalEpisode(synthetic.episodeId);
    const humanContributions = syntheticDetail.events.filter((event) => event.eventType === 'human_observation');
    assert.equal(humanContributions.length, 2);
    assert.equal(new Set(humanContributions.map((event) => event.episodeId)).size, 1);
    assert.deepEqual(humanContributions.map((event) => event.content.contributor.subject), ['Marcos Rodrigo Momo', 'Marcos Rodrigo Mom']);
    assert.ok(syntheticDetail.events.some((event) => event.eventType === 'governance_check'));
    assert.equal(syntheticDetail.effectiveness.length, 0);
    assert.equal(service.listExperimentalEffectiveness({ limit: 20 }).length, 0);
    const allHumanContributions = episodes.flatMap((episode) =>
      service.getExperimentalEpisode(episode.episodeId).events.filter((event) => event.eventType === 'human_observation')
    );
    assert.equal(allHumanContributions.length, 3);
    assert.deepEqual(
      [...new Set(allHumanContributions.map((event) => event.episodeId))].sort(),
      [historical.episodeId, synthetic.episodeId].sort()
    );

    const operational = JSON.parse(fs.readFileSync(operationalStore, 'utf8'));
    assert.deepEqual(operational.episodes.map((episode) => episode.episodeId), ['operational-sentinel']);
  } finally {
    delete process.env.EXPERIMENTAL_HCM_STORE_PATH;
    delete process.env.HCM_STORE_PATH;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
