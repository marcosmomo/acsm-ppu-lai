import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { extractAasAssetDescription } from '../lib/acsm/aasAssetDescription.mjs';
import { buildFunctionalSnapshot } from '../lib/evolution/functionalNormalizer.mjs';

const root = path.join('cps-defs', 'candidates', 'aas-v3.2-description-revision');
const contracts = [
  ['01', 'Siemens - FESTO Distribution/Conveyor Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client', '2'],
  ['02', 'Siemens - FESTO Joining Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client', '1'],
  ['03', 'Siemens - FESTO Sorting Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client', '1'],
];

const load = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

for (const [number, technicalDescription, expectedRevision] of contracts) {
  test(`CPS-LAI-${number} candidate is structurally compatible and functionally equivalent`, () => {
    const currentPath = path.join('cps-defs', `cps-lai-${number}-aas-acsm-compatible-revised.json`);
    const candidatePath = path.join(root, `cps-lai-${number}-aas-acsm-compatible-description-rev.json`);
    const current = load(currentPath);
    const candidate = load(candidatePath);
    const currentShell = current.assetAdministrationShells[0];
    const candidateShell = candidate.assetAdministrationShells[0];

    assert.equal(candidateShell.modelType, 'AssetAdministrationShell');
    assert.equal(candidateShell.id, currentShell.id);
    assert.equal(candidateShell.assetInformation.globalAssetId, currentShell.assetInformation.globalAssetId);
    assert.equal(candidateShell.administration.version, '1');
    assert.equal(candidateShell.administration.revision, expectedRevision);
    assert.equal(candidateShell.description[0].namesid, undefined);
    assert.match(candidateShell.description[0].text, new RegExp(technicalDescription.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.deepEqual(candidateShell.displayName, currentShell.displayName);
    assert.deepEqual(candidateShell.assetInformation, currentShell.assetInformation);
    assert.deepEqual(candidate.submodels, current.submodels);

    const before = buildFunctionalSnapshot(current);
    const after = buildFunctionalSnapshot(candidate);
    assert.equal(after.functionalHash, before.functionalHash);
    assert.deepEqual(after.declarations, before.declarations);
    assert.deepEqual(
      after.declarations.filter((item) => ['CAPABILITY', 'SERVICE'].includes(item.kind)),
      before.declarations.filter((item) => ['CAPABILITY', 'SERVICE'].includes(item.kind)),
    );

    const projected = extractAasAssetDescription(candidate);
    assert.equal(projected.source, 'assetAdministrationShells[0]/description[0]/text');
    assert.match(projected.description, new RegExp(technicalDescription.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const raw = fs.readFileSync(candidatePath);
    assert.match(crypto.createHash('sha256').update(raw).digest('hex'), /^[a-f0-9]{64}$/);
  });
}
