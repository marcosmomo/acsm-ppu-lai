import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { canApproveLifecycleGovernance } from '../lib/governance/uiState.mjs';
import { resolveGovernanceReviewCps } from '../lib/governance/governanceReviewView.mjs';

const plugSource = await readFile(new URL('../components/PlugFase.js', import.meta.url), 'utf8');
const playSource = await readFile(new URL('../components/PlayFase.js', import.meta.url), 'utf8');
const functionalitySource = await readFile(new URL('../components/CpsFunctionalityPanel.js', import.meta.url), 'utf8');
const governanceSource = await readFile(new URL('../components/GovernanceConfiguration.js', import.meta.url), 'utf8');
const contextSource = await readFile(new URL('../context/CPSContext.js', import.meta.url), 'utf8');
const css = (await readFile(new URL('../app/globals.css', import.meta.url), 'utf8')).toLowerCase();

test('Plug registry renders only catalog-backed CPS data', () => {
  assert.match(plugSource, /availableCPSNames\.map/);
  assert.match(plugSource, /cps\?\.aasMetadata\?\.submodelRefs/);
  assert.match(plugSource, /governancePermitsPlay/);
  assert.match(plugSource, /disabled=\{!governanceApproved\}/);
  assert.doesNotMatch(plugSource, /SYNTHETIC_PLUG_ASSETS|syntheticPlugDemonstration/);
});

test('Plug cards simplify only the station title and preserve the technical eyebrow', () => {
  assert.match(plugSource, /const cardTitle = formatCpsCardTitle\(\{ cpsId: cps\?\.id, name \}\);/);
  assert.match(plugSource, /className="plug-asset-card-eyebrow">\{txt\(cps\?\.id, 'CPS'\)\}/);
  assert.match(plugSource, /className="plug-asset-card-title">\{txt\(cardTitle\)\}/);
});

test('Plug card header aligns the technical identifier and real lifecycle badge above the title', () => {
  assert.match(
    plugSource,
    /className="plug-asset-card-identity-row">[\s\S]*?className="plug-asset-card-eyebrow">\{txt\(cps\?\.id, 'CPS'\)\}[\s\S]*?className=\{`plug-asset-state-badge \$\{getLifecycleBadgeClass\(\{ inPlay, maintenanceInProgress \}\)\}`\}[\s\S]*?getLifecycleBadgeLabel\(\{[\s\S]*?lifecyclePhase,[\s\S]*?hasActivePlugCycle: projectedProfile\?\.plugCycleStatus === 'ACTIVE',[\s\S]*?\}\)[\s\S]*?<\/div>\s*<h4 className="plug-asset-card-title">\{txt\(cardTitle\)\}<\/h4>/
  );
  assert.equal((plugSource.match(/className=\{`plug-asset-state-badge/g) || []).length, 1);
  assert.match(css, /\.plug-asset-card-identity-row \{[^}]*display: flex;[^}]*align-items: center;[^}]*justify-content: space-between;/s);
  assert.match(css, /\.plug-asset-state-badge \{[^}]*flex: 0 0 auto;/s);
});

test('Plug cards omit redundant metadata and open AAS functionality without a PPU transition', () => {
  assert.doesNotMatch(plugSource, /MQTT Topic:|Broker:|AAS:\s*\{/);
  assert.doesNotMatch(plugSource, /Discovered Capabilities|plug-asset-capability-(?:groups|chip)/);
  assert.match(plugSource, /<dt>AAS submodels<\/dt>/);
  assert.match(plugSource, /import CpsFunctionalityPanel from '\.\/CpsFunctionalityPanel'/);
  assert.match(plugSource, /onClick=\{\(\) => setFunctionalityModalCps\(\{ \.\.\.cps, governanceProfile \}\)\}/);
  assert.match(plugSource, /className="restart-btn play-primary-action plug-cps-functionality-button"/);
  assert.match(plugSource, /<CpsFunctionalityPanel[\s\S]*?cps=\{functionalityModalCps\}/);
  assert.doesNotMatch(functionalitySource, /plugCPS|addCPS|unplugCPS|registerCPS|CPS Services/);
  assert.match(functionalitySource, /No functionalities declared in AAS/);
  assert.match(plugSource, />\s*CPS Functionality\s*</);
  assert.doesNotMatch(plugSource, />\s*CPS Services\s*</);
  assert.match(playSource, />\s*CPS Services\s*</);
  assert.doesNotMatch(playSource, />\s*CPS Functionality\s*</);
});

test('temporary figure demonstrations are absent from operational frontend wiring', () => {
  const operationalSources = `${plugSource}\n${playSource}\n${contextSource}`;
  assert.doesNotMatch(operationalSources, /Show temporary|SyntheticDemonstrationPanel/);
  assert.doesNotMatch(operationalSources, /normalizeSyntheticDemonstrationMessage/);
  assert.doesNotMatch(operationalSources, /mergeSyntheticDemonstrationSnapshot/);
});

test('PPU controls use shared Details geometry with operation-specific colors', () => {
  assert.match(plugSource, /className="exit-btn ppu-action-button ppu-action-unplug"[\s\S]*?onClick=\{\(\) => handleUnplug\(cps\)\}/);
  assert.match(plugSource, /className="start-ops-btn ppu-action-button ppu-action-play"[\s\S]*?const ok = await addCPS\(name\)/);
  assert.match(plugSource, /className="start-ops-btn ppu-action-button ppu-action-plug"[\s\S]*?onClick=\{\(\) => handlePlug\(cps\)\}/);
  assert.match(playSource, /play-primary-action-unplug ppu-action-button ppu-action-unplug[\s\S]*?onClick=\{\(\) => handleExit\(cps\)\}/);

  const sharedRule = css.match(/\.ppu-action-button \{[^}]*\}/s)?.[0] || '';
  for (const declaration of [
    'min-height: 38px',
    'border-radius: 12px',
    'padding: 9px 12px',
    'font-family: arial, helvetica, sans-serif',
    'font-size: 0.72rem',
    'font-weight: 700',
    'line-height: 1.2',
  ]) assert.match(sharedRule, new RegExp(declaration.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  assert.match(css, /\.ppu-action-button\.ppu-action-plug \{[^}]*background: #007bff;/s);
  assert.match(css, /\.ppu-action-button\.ppu-action-play \{[^}]*background: #198754;/s);
  assert.match(css, /\.ppu-action-button\.ppu-action-unplug \{[^}]*background: #dc3545;/s);
});

test('Plug API label becomes Plug Services without changing its modal handler', () => {
  assert.match(plugSource, /className="play-dashboard-btn"[\s\S]*?onClick=\{openPlugApiModal\}[\s\S]*?>\s*Plug Services\s*<\/button>/);
  assert.doesNotMatch(plugSource, />\s*Plug API\s*<\/button>/);
  assert.match(plugSource, /const openPlugApiModal = \(\) => \{[\s\S]*?setPlugApiModalOpen\(true\);[\s\S]*?loadPlugApiInspection\(\);/);
  assert.match(playSource, />\s*Play Services\s*<\/button>/);
});

test('compact Governance Profile aligns its real status with Apply Governance', () => {
  assert.doesNotMatch(governanceSource, />\s*Review Governance\s*</);
  assert.match(
    governanceSource,
    /<div className=\{`governance-config-compact-controls\$\{diagnosticEnabled \? ' has-diagnostics' : ''\}`\}>[\s\S]*?formatStatus\(profile\?\.status\)[\s\S]*?className="restart-btn governance-apply-button"[\s\S]*?onClick=\{handleReview\}[\s\S]*?disabled=\{isLoading\}[\s\S]*?>\s*Apply Governance\s*<\/button>/
  );
  assert.match(css, /\.governance-config-compact-controls \{[^}]*display: flex;[^}]*align-items: center;[^}]*justify-content: space-between;[^}]*flex-wrap: nowrap;/s);
  assert.match(css, /\.governance-apply-button \{[^}]*border-radius: 12px;[^}]*background: #119fb2;[^}]*color: #fff;/s);
  assert.match(css, /\.governance-config-compact \.governance-status \{[^}]*flex: 1 1 auto;[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/s);
  assert.match(governanceSource, /onClick=\{\(\) => onApprove\?\.\(cps\?\.id, profile\)\}/);
  assert.match(governanceSource, /onClick=\{\(\) => onReject\?\.\(cps\?\.id, profile\)\}/);
  assert.match(governanceSource, /const savedProfile = await onSave\?\.\(cps\?\.id,[\s\S]*?\}, profile\);/);
});

test('Governance modal footer is status-specific and never repeats the card Apply Governance action', () => {
  const modalFooter = governanceSource.slice(governanceSource.indexOf('{isOpen ? (\n        <div className="governance-config-actions">'));
  assert.match(modalFooter, /isPendingApproval \? \([\s\S]*?Save Changes[\s\S]*?Approve Governance[\s\S]*?Reject Governance[\s\S]*?\) : null/);
  assert.match(modalFooter, /Close[\s\S]*?<\/button>/);
  assert.doesNotMatch(modalFooter, /Apply Governance/);
  assert.match(governanceSource, /!profile && !isLoading && !errorMessage[\s\S]*?className="governance-no-profile"[\s\S]*?No active Governance Profile/);
  assert.match(governanceSource, /className="restart-btn governance-apply-button"[\s\S]*?onClick=\{handleReview\}[\s\S]*?>\s*Apply Governance\s*</);
  assert.match(plugSource, /createPortal\([\s\S]*?document\.body/);
  assert.match(css, /\.governance-no-profile \{[^}]*border-left: 4px solid #64748b;[^}]*line-height: 1\.5;/s);
});

test('Plug cards display the resolved active profile and explain a DENIED Play block', () => {
  assert.match(plugSource, /resolveActiveGovernanceProfile\(\{[\s\S]*?projectedProfile,[\s\S]*?contextProfile,[\s\S]*?\}\)/);
  assert.match(plugSource, /const governanceStatus = txt\(governanceProfile\?\.status, 'NOT_DEFINED'\);/);
  assert.match(plugSource, /Play blocked: the active Plug cycle has a human DENIED governance decision/);
  assert.match(plugSource, /disabled=\{!governanceApproved\}/);
});

test('DENIED Plug cards keep Play blocked and expose the existing Unplug handler for reevaluation', () => {
  assert.match(
    plugSource,
    /governanceStatus === 'DENIED' \? \([\s\S]*?className="exit-btn ppu-action-button ppu-action-unplug"[\s\S]*?onClick=\{\(\) => handleUnplug\(cps\)\}[\s\S]*?Close this denied Plug cycle[\s\S]*?A new Plug will require a fresh human governance decision/
  );
  assert.match(plugSource, /className="start-ops-btn ppu-action-button ppu-action-play"[\s\S]*?disabled=\{!governanceApproved\}/);
  assert.match(plugSource, /unpluggingCpsId === cps\?\.id \? 'Unplugging…' : 'Unplug'/);
  assert.match(css, /\.plug-asset-card-action-group \{[^}]*display: flex;[^}]*flex-direction: column;[^}]*gap: 8px;/s);
});

test('closed Unplug cycles recover the registered CPS badge to Ready without an active profile', () => {
  assert.match(plugSource, /lifecyclePhase === 'unplug' && hasActivePlugCycle\) return 'Unplug'/);
  assert.match(plugSource, /hasActivePlugCycle: projectedProfile\?\.plugCycleStatus === 'ACTIVE'/);
});

test('Apply Governance selects the clicked CPS before refresh and mounts its modal in a body portal', () => {
  assert.match(plugSource, /const handleReviewGovernance = async \(cps, expectedProfile = null\) => \{[\s\S]*?const cpsId = cps\?\.id \|\| cps\?\.cpsId;[\s\S]*?setSelectedGovernanceCpsId\(cpsId\);[\s\S]*?setSelectedGovernanceCpsSeed\(\{ \.\.\.cps, id: cpsId \}\);[\s\S]*?refreshGovernanceProfile\?\.\(cpsId\)/);
  assert.match(plugSource, /createPortal\([\s\S]*?className="modal-overlay governance-modal-overlay"[\s\S]*?<GovernanceConfiguration[\s\S]*?document\.body/);
  assert.match(plugSource, /Unable to load Governance Profile for \$\{cpsId\}\.[\s\S]*?errorMessage=\{governancePanelError\}/);
  assert.match(plugSource, /Cannot open Governance Profile: this CPS has no identifier\.[\s\S]*?setErrorMsg\(message\)/);
  assert.match(css, /\.plug-fase-wrapper \{[\s\S]*?overflow: hidden;/);
  assert.match(css, /\.governance-modal-overlay \{[^}]*z-index: 10050;/s);
  assert.match(css, /\.governance-modal \{[^}]*max-height: min\(90vh, 860px\);[^}]*overflow-y: auto;/s);
  assert.match(governanceSource, /onClick=\{handleReview\}/);
  assert.match(governanceSource, /onReview\(cps\)/);
  assert.match(plugSource, /onReview=\{handleReviewGovernance\}/);
  assert.match(governanceSource, /This active Plug cycle was denied by human review[\s\S]*?fresh PENDING_APPROVAL profile[\s\S]*?does not reopen or replace the denied profile/);
});

test('development governance diagnostics expose click, modal, profile, API status and visible feedback', () => {
  for (const diagnostic of [
    '[Governance] button clicked',
    '[Governance] opening modal',
    '[Governance] modal mounted',
    '[Governance] active profile resolved',
    '[Governance] API error',
  ]) {
    assert.ok(`${plugSource}\n${governanceSource}\n${contextSource}`.includes(diagnostic), diagnostic);
  }
  assert.match(plugSource, /diagnosticEnabled=\{process\.env\.NODE_ENV === 'development'\}/);
  assert.match(governanceSource, /diagnosticEnabled && diagnosticStatus[\s\S]*?className="governance-diagnostic-indicator"[\s\S]*?role="status"/);
  assert.match(contextSource, /profile API response[\s\S]*?status: response\.status[\s\S]*?response\.ok/);
  assert.match(contextSource, /console\.error\('\[Governance\] API error'/);
  assert.match(governanceSource, /isLoading = false/);
  assert.match(governanceSource, /disabled=\{isLoading\}/);
  assert.match(css, /\.governance-diagnostic-indicator \{[^}]*flex: 1 0 100%;[^}]*overflow-wrap: anywhere;/s);
});

test('governance review resolves the selected profile without a Plug projection and gates decision controls by status', () => {
  const profile = (status) => ({
    cpsId: 'cpslai3', profileId: `profile-${status}`, profileVersion: 4,
    plugCycleId: 'cycle-3', plugCycleStatus: 'ACTIVE', status,
  });
  const selectedCps = { id: 'cpslai3', nome: 'CPS-LAI-03', lifecyclePhase: 'plug' };
  for (const status of ['PENDING_APPROVAL', 'APPROVED', 'DENIED']) {
    const selected = resolveGovernanceReviewCps({
      selectedCps,
      selectedCpsId: 'cpslai3',
      availableCPS: [],
      plugProjectedAssets: [],
      governanceProfiles: { cpslai3: profile(status) },
    });
    assert.equal(selected.id, 'cpslai3');
    assert.equal(selected.governanceProfile.profileId, `profile-${status}`);
    assert.equal(selected.governanceStatus, status);
    assert.equal(
      canApproveLifecycleGovernance({ registered: true, profile: selected.governanceProfile }),
      status === 'PENDING_APPROVAL'
    );
  }
  assert.match(governanceSource, /isPendingApproval \? \([\s\S]*?Approve Governance[\s\S]*?Reject Governance[\s\S]*?\) : null/);
  assert.match(governanceSource, /errorMessage \? \([\s\S]*?role="alert"[\s\S]*?\{txt\(errorMessage\)\}/);
  const wrongProfile = resolveGovernanceReviewCps({
    selectedCps,
    selectedCpsId: 'cpslai3',
    governanceProfiles: { cpslai3: { ...profile('APPROVED'), cpsId: 'cpslai1' } },
  });
  assert.equal(wrongProfile.governanceProfile, null);
});

test('automatic Governance review pins the complete Plug identity and never falls back to an older approved profile', () => {
  const pending = {
    cpsId: 'cpslai1', profileId: 'profile-new', profileVersion: 370,
    plugCycleId: 'cycle-new', plugEventId: 'event-new',
    plugCycleStatus: 'ACTIVE', status: 'PENDING_APPROVAL',
  };
  const approvedOld = {
    ...pending, profileId: 'GOV-CPSLAI1-369', profileVersion: 369,
    plugCycleId: 'cycle-old', plugEventId: 'event-old', status: 'APPROVED',
  };
  const selected = resolveGovernanceReviewCps({
    selectedCps: { id: 'cpslai1', lifecyclePhase: 'plug', governanceProfile: pending },
    selectedCpsId: 'cpslai1',
    availableCPS: [{ id: 'cpslai1', lifecyclePhase: 'plug', governanceProfile: approvedOld }],
    governanceProfiles: { cpslai1: approvedOld },
    expectedProfile: pending,
  });
  assert.equal(selected.governanceProfile, pending);
  assert.equal(selected.governanceStatus, 'PENDING_APPROVAL');

  const conflict = resolveGovernanceReviewCps({
    selectedCps: { id: 'cpslai1', lifecyclePhase: 'plug', governanceProfile: approvedOld },
    selectedCpsId: 'cpslai1',
    governanceProfiles: { cpslai1: approvedOld },
    expectedProfile: pending,
  });
  assert.equal(conflict.governanceProfile, null);
  assert.equal(conflict.governanceStatus, 'NOT_DEFINED');

  const incomplete = resolveGovernanceReviewCps({
    selectedCps: { id: 'cpslai1', lifecyclePhase: 'plug', governanceProfile: approvedOld },
    selectedCpsId: 'cpslai1',
    governanceProfiles: { cpslai1: approvedOld },
    expectedProfile: { ...pending, plugEventId: null },
  });
  assert.equal(incomplete.governanceProfile, null);
});

test('Asset Description uses only the AAS-qualified projection and keeps the required empty state', () => {
  assert.match(plugSource, /txt\(cps\?\.aasDescription, 'Description not available in AAS'\)/);
  assert.doesNotMatch(plugSource, /txt\(cps\?\.descricao/);
  assert.match(css, /\.plug-asset-description \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/s);
  assert.doesNotMatch(css.match(/\.plug-asset-description \{[^}]*\}/s)?.[0] || '', /line-clamp|overflow: hidden/);
});
