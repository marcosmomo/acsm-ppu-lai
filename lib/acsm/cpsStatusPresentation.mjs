const normalizeToken = (value) =>
  String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

export const normalizeOperationalState = (value) => {
  const state = normalizeToken(value);
  if (['active', 'run', 'running', 'rodando'].includes(state)) return 'running';
  if (['stop', 'stopped', 'paused', 'inactive', 'parado'].includes(state)) return 'stopped';
  if (['maintenance', 'manutencao', 'manutenção'].includes(state)) return 'maintenance';
  if (['initializing', 'initialising'].includes(state)) return 'initializing';
  if (['intervention'].includes(state)) return 'intervention';
  if (['awaiting_replacement', 'waiting', 'espera'].includes(state)) return 'awaiting_replacement';
  if (['failure', 'fail', 'error', 'falha'].includes(state)) return 'failure';
  if (['ready', 'pronto'].includes(state)) return 'ready';
  if (['unplug', 'unplugged'].includes(state)) return 'unplugged';
  if (['return', 'returning'].includes(state)) return 'returning';
  return 'unknown';
};

const OPERATIONAL_STATES = Object.freeze({
  running: { label: 'Running', tone: 'active' },
  stopped: { label: 'Stopped', tone: 'stopped' },
  maintenance: { label: 'Maintenance', tone: 'maintenance' },
  initializing: { label: 'Initializing', tone: 'initializing' },
  intervention: { label: 'Intervention', tone: 'intervention' },
  awaiting_replacement: { label: 'Awaiting replacement', tone: 'waiting' },
  failure: { label: 'Failure', tone: 'failure' },
  ready: { label: 'Ready', tone: 'ready' },
  unplugged: { label: 'Unplugged', tone: 'failure' },
  returning: { label: 'Returning', tone: 'ready' },
  unknown: { label: 'Unknown', tone: 'unknown' },
});

export const getOperationalStatePresentation = (value) => {
  const state = normalizeOperationalState(value);
  return { state, ...OPERATIONAL_STATES[state] };
};

export const normalizePhysicalOperationMode = (value) => {
  const mode = normalizeToken(value).toUpperCase();
  if (mode === 'STEPBYSTEP') return 'STEP_BY_STEP';
  return ['INIT', 'MANUAL', 'STEP_BY_STEP', 'AUTOMATIC'].includes(mode) ? mode : 'UNKNOWN';
};

const MODE_TONES = Object.freeze({
  AUTOMATIC: 'active',
  MANUAL: 'manual',
  STEP_BY_STEP: 'maintenance',
  INIT: 'ready',
  UNKNOWN: 'unknown',
});

export const getOperationModePresentation = (value) => {
  const mode = normalizePhysicalOperationMode(value);
  return { mode, label: mode, tone: MODE_TONES[mode] };
};

const qualifiedPhysicalOperationalState = (cps) => {
  const operationalData = cps?.operationalData || {};
  const state = normalizeOperationalState(operationalData.physicalOperationalState);
  const evidence = operationalData.physicalOperationalStateEvidence;
  if (!evidence || typeof evidence !== 'object') return 'unknown';

  // Known CPS-LAI-01 adapter limitation: RUNNING/STOPPED evidence is emitted
  // only when its lifecyclePhase is `play`. The flow is intentionally not
  // changed here; a missing phase therefore remains UNKNOWN.
  // A physical state must carry state-specific evidence. A mode marker alone
  // never proves running, stopped, maintenance or intervention.
  const source = String(evidence.evidenceSource || '').trim().toUpperCase();
  const reason = String(evidence.reason || '').trim().toUpperCase();
  if (state === 'running' && source === 'PHYSICALLY_VALIDATED_SENSORS' &&
      reason === 'RECENT_PHYSICAL_ACTIVITY_ON_VALIDATED_SENSOR') return state;
  if (state === 'stopped' && source === 'PHYSICALLY_VALIDATED_SENSORS' &&
      reason === 'PHYSICAL_INACTIVITY_THRESHOLD_EXCEEDED') return state;
  return 'unknown';
};

export const getOperationalStateForPresentation = (cps, operationalState, physicalEvidence = {}) => {
  const cpsId = String(cps?.id ?? cps?.cpsId ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^([a-z]+)0*([0-9]+)$/, '$1$2');
  if (cpsId === 'cpslai2') {
    return qualifiedPhysicalOperationalState(cps);
  }
  if (cpsId === 'cpslai3') {
    return qualifiedPhysicalOperationalState(cps);
  }
  if (cpsId !== 'cpslai1') return operationalState;

  return qualifiedPhysicalOperationalState(cps);
};

export const operationalStateBadgeClass = (value) =>
  `feat-badge feat-${getOperationalStatePresentation(value).tone}`;

export const operationModeBadgeClass = (value) =>
  `feat-badge feat-${getOperationModePresentation(value).tone}`;

export const operationalStateCardClass = (value, cpsId) => {
  const normalizedCpsId = String(cpsId ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^([a-z]+)0*([0-9]+)$/, '$1$2');
  const physicalCardClass = normalizedCpsId === 'cpslai1'
    ? ' cps-lai-01-operational-card'
    : normalizedCpsId === 'cpslai2'
      ? ' cps-lai-02-operational-card'
      : normalizedCpsId === 'cpslai3'
        ? ' cps-lai-03-operational-card'
        : '';
  return `cps-item-play status-${getOperationalStatePresentation(value).state}${physicalCardClass}`;
};
