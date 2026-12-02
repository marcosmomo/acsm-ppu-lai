import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { formatCpsCardTitle } from '../lib/acsm/cpsCardTitle.mjs';

const contracts = [
  ['01', 'cpslai1', 'Distribution/Conveyor Station'],
  ['02', 'cpslai2', 'Joining Station'],
  ['03', 'cpslai3', 'Sorting Station'],
];

for (const [number, cpsId, expected] of contracts) {
  test(`${cpsId} uses its AAS display name without the technical prefix`, () => {
    const document = JSON.parse(fs.readFileSync(
      `cps-defs/cps-lai-${number}-aas-acsm-compatible-revised.json`,
      'utf8'
    ));
    const aasName = document.assetAdministrationShells[0].displayName[0].text;
    assert.equal(formatCpsCardTitle({ cpsId, name: aasName }), expected);
  });
}

test('other CPS titles and managed titles without the prefix remain unchanged', () => {
  assert.equal(formatCpsCardTitle({ cpsId: 'cpslai9', name: 'CPS-LAI-09 – Other Station' }), 'CPS-LAI-09 – Other Station');
  assert.equal(formatCpsCardTitle({ cpsId: 'cpslai2', name: 'Joining Station' }), 'Joining Station');
});
