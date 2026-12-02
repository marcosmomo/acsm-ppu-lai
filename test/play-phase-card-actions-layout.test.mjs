import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const component = fs.readFileSync('components/PlayFase.js', 'utf8');
const servicesComponent = fs.readFileSync('components/CpsServicesCatalog.js', 'utf8');
const serviceCatalog = fs.readFileSync('lib/acsm/cpsServiceCatalog.mjs', 'utf8');
const css = fs.readFileSync('app/globals.css', 'utf8');

test('Play cards expose the four requested primary actions', () => {
  for (const label of [
    'CPS Services',
    'Analytics',
  ]) assert.match(component, new RegExp(`>${label}<|>\\s*${label}\\s*<`), `missing ${label}`);
  assert.match(component, /buttonLabel="HCM \/ Human Decision"/);
  assert.match(component, /cpsId=\{normalizedCpsId\}/);
  assert.match(component, /\? 'Unplugging…' : 'Unplug'/);
  assert.doesNotMatch(component, />\s*Restart\s*</);
  assert.doesNotMatch(component, />\s*Stop\s*</);
});

test('Play cards simplify only the station title and preserve the technical eyebrow', () => {
  assert.match(component, /const cardTitle = formatCpsCardTitle\(\{ cpsId: normalizedCpsId, name: cps\.nome \}\);/);
  assert.match(component, /className="play-cps-eyebrow">\{cps\.id \|\| normalizedCpsId\}/);
  assert.match(component, /className="cps-name">\{cardTitle\}/);
});

test('Play Services keeps the existing Play API inspection handler and neighboring controls', () => {
  assert.match(
    component,
    />\s*ACSM Dashboard\s*<\/button>[\s\S]*?>\s*HCM\s*<\/button>[\s\S]*?onClick=\{openPlayApiModal\}[\s\S]*?title="Inspect GET \/api\/acsm\/play"[\s\S]*?>\s*Play Services\s*<\/button>/
  );
  assert.doesNotMatch(component, />\s*Play API\s*<\/button>/);
  assert.match(component, /const openPlayApiModal = \(\) => \{[\s\S]*?setPlayApiModalOpen\(true\);[\s\S]*?loadPlayApiInspection\(\);/);
  assert.match(component, /id="play-api-modal-title"[\s\S]*?>\s*Play Services API\s*</);
});

test('primary actions keep the requested order and shared Details-style presentation', () => {
  const actionsStart = component.indexOf('className="action-buttons play-primary-actions"');
  const actionsEnd = component.indexOf('</div>', actionsStart);
  const actions = component.slice(actionsStart, actionsEnd);
  const labels = ['Analytics', 'HCM / Human Decision', 'CPS Services', 'Unplug'];
  const positions = labels.map((label) => actions.indexOf(label));
  assert.ok(positions.every((position) => position >= 0), 'all four actions must be present');
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'primary action order changed');
  assert.equal((actions.match(/restart-btn play-primary-action/g) || []).length, 4);
  assert.match(actions, /play-primary-action-unplug/);
  const sharedRule = css.match(/\.play-primary-action \{[^}]*\}/s)?.[0] || '';
  for (const declaration of [
    'min-height: 38px',
    'padding: 9px 12px',
    'font-family: Arial, sans-serif',
    'font-size: 0.72rem',
    'font-weight: 700',
    'line-height: 1.2',
    'background: #119fb2',
    'color: #fff',
  ]) assert.match(sharedRule, new RegExp(declaration.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(css, /\.play-primary-action-unplug \{[\s\S]*?background: #dc3545;[\s\S]*?color: #fff;/);
  assert.doesNotMatch(css, /\.action-buttons > :is\(button, a\)\[title\*="analytics" i\]/);
  assert.doesNotMatch(css, /\.play-primary-actions > (?:button|a)/);
});

test('every CPS opens the same seven-service catalog without CPS-specific extras', () => {
  assert.match(component, /import CpsServicesCatalog from '\.\/CpsServicesCatalog'/);
  assert.match(component, /<CpsServicesCatalog[\s\S]*?cps=\{servicesModalCps\}/);
  assert.match(servicesComponent, /className="modal cps-services-modal"/);
  assert.match(servicesComponent, /className="cps-services-grid"/);
  assert.match(servicesComponent, /className=\{`cps-service-card/);
  for (const id of ['description', 'data', 'history', 'oee', 'health', 'datasheet', 'data-publication']) {
    assert.match(serviceCatalog, new RegExp(`'${id}'`));
  }
  assert.doesNotMatch(serviceCatalog, /id: 'data-space'|name: 'Federated Discovery'/);
  assert.match(servicesComponent, /<DataResourcePublicationPanel pinnedProviderId=\{cpsId\} \/>/);
  assert.match(servicesComponent, /import DataResourcePublicationPanel from '\.\/DataResourcePublicationPanel'/);
  assert.match(component, /Discovery Data/);
  assert.doesNotMatch(serviceCatalog, /HCM \/ Human Decision/);
});

test('existing action destinations and handlers remain connected', () => {
  assert.match(serviceCatalog, /id: 'datasheet'/);
  assert.match(serviceCatalog, /id: 'oee'/);
  assert.match(serviceCatalog, /id: 'description'/);
  assert.match(serviceCatalog, /id: 'data'/);
  assert.match(serviceCatalog, /id: 'history'/);
  assert.match(serviceCatalog, /id: 'health'/);
  assert.match(component, /href=\{analyticsHref\}/);
  assert.match(serviceCatalog, /id: 'data-publication'/);
  assert.match(component, /onClick=\{\(\) => handleExit\(cps\)\}/);
  assert.match(component, /disabled=\{!isStopped \|\| unpluggingCpsId === cps\?\.id\}/);
});

test('Operational monitoring keeps only its heading while actions remain responsive', () => {
  assert.match(component, /<section className="play-operational-monitoring"[\s\S]*?<h4>Operational monitoring<\/h4>\s*<\/section>/);
  assert.doesNotMatch(component, /className="play-monitoring-(?:grid|metric|label|provenance)/);
  assert.doesNotMatch(component, /Synthetic provenance/);
  assert.match(component, /className="action-buttons play-primary-actions"/);
  assert.match(css, /\.play-fase \.action-buttons \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 560px\)[\s\S]*?\.play-fase \.play-primary-actions[\s\S]*?grid-template-columns: 1fr/);
  assert.doesNotMatch(css, /\.play-monitoring-(?:grid|metric|label|provenance)/);
});

test('primary actions are rendered before Operational monitoring and detailed indicators', () => {
  const actions = component.indexOf('className="action-buttons play-primary-actions"');
  const monitoring = component.indexOf('className="play-operational-monitoring"');
  const operationalState = component.indexOf('className="single-feature-card play-cps-indicator play-cps-state-indicator"');
  assert.ok(actions >= 0 && monitoring > actions, 'Operational monitoring must follow primary actions');
  assert.ok(operationalState > monitoring, 'Detailed operational indicators must follow monitoring');
});

test('outer card sizing and operational color selectors are preserved', () => {
  assert.match(css, /\.cps-item-play\.cps-lai-01-operational-card\.status-running/);
  assert.match(css, /\.cps-item-play\.cps-lai-02-operational-card\.status-stopped/);
  assert.match(css, /\.cps-item-play\.cps-lai-03-operational-card\.status-maintenance/);
  assert.doesNotMatch(component, /style=\{\{[^}]*?(width|height)/s);
});

test('CPS-LAI-01 keeps the shared Play card layout without Production Metrics', () => {
  assert.doesNotMatch(component, /Production Metrics/);
  assert.doesNotMatch(component, /formatProductionCount|formatCycleTimeMs/);
  for (const label of ['Operational State', 'Operation Mode', 'Health Indicator']) {
    assert.match(component, new RegExp(label));
  }
  assert.match(component, /play-cps-oee-panel/);
});

test('all CPS cards use the compact CPS-LAI-01 OEE presentation', () => {
  const oeePanelStart = component.indexOf('className="single-feature-card play-cps-oee-panel"');
  const oeePanelEnd = component.indexOf('className="single-feature-card play-cps-operation-panel"', oeePanelStart);
  const oeePanel = component.slice(oeePanelStart, oeePanelEnd);

  assert.ok(oeePanelStart >= 0 && oeePanelEnd > oeePanelStart);
  for (const label of ['Local OEE', 'Last OEE update', 'Availability', 'Performance', 'Quality']) {
    assert.match(oeePanel, new RegExp(label));
  }
  assert.doesNotMatch(oeePanel, /Experimental OEE|Último OEE|Calculation:|Reason:|>\s*Synthetic\s*</);
  assert.match(oeePanel, /usesSyntheticIndicators \? formatSyntheticPercent\(oeeValue\) : formatPercent\(oeeValue\)/);
});

test('Operation blocks use the compact shared label and preserve status details', () => {
  assert.ok((component.match(/<strong>Operation<\/strong>/g) || []).length >= 2);
  assert.doesNotMatch(component, /Operation:\s*<strong/);
  assert.match(component, /Last update:[\s\S]*?<span>\{when\}<\/span>/);
  assert.match(component, /onClick=\{\(\) => openStatusDetails\(cps, feat\)\}/);
  assert.match(component, /title="Explain current CPS status"/);
});
