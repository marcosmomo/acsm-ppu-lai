import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { extractAasAssetDescription } from '../lib/acsm/aasAssetDescription.mjs';

const load = (name) => JSON.parse(fs.readFileSync(`cps-defs/${name}`, 'utf8'));

const contracts = [
  {
    file: 'cps-lai-01-aas-acsm-compatible-revised.json',
    description: 'Siemens - FESTO Distribution/Conveyor Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client',
  },
  {
    file: 'cps-lai-02-aas-acsm-compatible-revised.json',
    description: 'Siemens - FESTO Joining Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client',
  },
  {
    file: 'cps-lai-03-aas-acsm-compatible-revised.json',
    description: 'Siemens - FESTO Sorting Station LAI - S7-1500 PLC - OPC UA Server - MQTT Client',
  },
];

for (const contract of contracts) {
  test(`${contract.file} projects its real shell description namesid`, () => {
    assert.deepEqual(extractAasAssetDescription(load(contract.file)), {
      description: contract.description,
      source: 'assetAdministrationShells[0]/description[0]/namesid',
    });
  });
}

test('pt-BR namesid has priority over other languages without reading text', () => {
  const document = {
    assetAdministrationShells: [{
      description: [
        { language: 'en', text: 'English text must not be used.', namesid: 'English namesid' },
        { language: 'pt-BR', text: 'Texto que não deve ser usado.', namesid: 'Descrição pt-BR' },
      ],
    }],
  };

  assert.deepEqual(extractAasAssetDescription(document), {
    description: 'Descrição pt-BR',
    source: 'assetAdministrationShells[0]/description[1]/namesid',
  });
});

test('another language is used when pt-BR namesid is absent or invalid', () => {
  const document = {
    assetAdministrationShells: [{
      description: [
        { language: 'pt-BR', text: 'Texto ignorado.', namesid: 'FIELD_CONFIRMATION_REQUIRED' },
        { language: 'en', text: 'Ignored text.', namesid: 'Valid project description' },
      ],
    }],
  };

  assert.equal(extractAasAssetDescription(document).description, 'Valid project description');
});

test('missing, empty, and placeholder namesid values return the required empty projection', () => {
  for (const namesid of [undefined, '', '   ', 'FIELD_CONFIRMATION_REQUIRED']) {
    const document = {
      assetAdministrationShells: [{ description: [{ language: 'pt-BR', text: 'Must be ignored.', namesid }] }],
    };
    assert.deepEqual(extractAasAssetDescription(document), {
      description: 'Must be ignored.',
      source: 'assetAdministrationShells[0]/description[0]/text',
    });
  }
});

test('standard AAS description text is used when the project extension is absent', () => {
  const document = {
    assetAdministrationShells: [{ description: [{ language: 'en', text: 'Standard AAS description' }] }],
  };
  assert.deepEqual(extractAasAssetDescription(document), {
    description: 'Standard AAS description',
    source: 'assetAdministrationShells[0]/description[0]/text',
  });
});
