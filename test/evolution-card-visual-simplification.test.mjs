import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('components/AasFunctionalCapabilitiesPreview.js', 'utf8');

test('Evolution card keeps exactly the requested dynamic summary fields', () => {
  assert.match(source, /AAS Functional Capabilities — \{formatCpsTitle\(titleCpsId\)\}/);
  assert.match(source, /<dt>CPS<\/dt><dd>\{preview\.cpsId\}<\/dd>/);
  assert.match(source, /<dt>AAS version<\/dt><dd>\{preview\.version/);
  assert.match(source, /<dt>Total<\/dt><dd>\{preview\.capabilities\.length\}/);
  assert.match(source, /<h6 className="aas-functional-preview-section-title">Functional Capabilities<\/h6>/);
  assert.match(source, /Declared services \(\{preview\.services\.length\}\)/);
  assert.match(source, /<h6>Baseline<\/h6>/);
});

test('each functional capability card renders its existing name only', () => {
  const capabilityBlock = source.slice(
    source.indexOf('{preview.capabilities.map'),
    source.indexOf('</div>', source.indexOf('{preview.capabilities.map'))
  );
  assert.match(capabilityBlock, /<h6>\{capability\.name\}<\/h6>/);
  assert.doesNotMatch(capabilityBlock, /capability\.(attributes|evidenceLevel)|<code>|<small>|<li>/);
  assert.equal((capabilityBlock.match(/\{capability\.identity\}/g) || []).length, 1, 'identity is used only as the React key');
});

test('technical identity, evidence, hash, binding and change details are hidden from the card', () => {
  for (const hiddenLabel of [
    'AAS ID', 'Asset ID', 'Source', 'Evidence', 'Binding', 'Plug cycle', 'SHA-256',
    'Functional Changes Detected', 'Before:', 'Current:',
  ]) assert.equal(source.includes(hiddenLabel), false, `unexpected visual label: ${hiddenLabel}`);
});

test('presentation remains read-only and independent from operational systems', () => {
  assert.doesNotMatch(source, /useCPSContext|fetch\s*\(|axios|localStorage|EvolutionStore|governanceStore|mqtt|opcua|plugCPS|addCPS/i);
});
