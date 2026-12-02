const SERVICE_IDS = Object.freeze([
  'description', 'data', 'history', 'oee', 'health', 'datasheet', 'data-publication',
]);
const STALE_AFTER_MS = 15_000;

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
const finite = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const normalizeId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([0-9]+)$/, 'cpslai$1');

function hasSyntheticProvenance(value) {
  const serialized = JSON.stringify(value || {}).toLowerCase();
  return /synthetic|demonstration|fixture|evolution[-_ ]?v[123]|scenario.{0,24}(?:selected|demo)/.test(serialized);
}

function timestampOf(value) {
  const candidate = value?.timestamp ?? value?.ts ?? value?.lastUpdate ?? value?.publishedAt ?? value?.collectedAt;
  const timestamp = typeof candidate === 'number' ? candidate : Date.parse(candidate || '');
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function classifyEvidence(value, now = Date.now()) {
  if (!isObject(value) || hasSyntheticProvenance(value)) return 'NO_DATA';
  if (isObject(value.communication) && value.communication.dataFresh !== true) return 'UNAVAILABLE';
  const timestamp = timestampOf(value);
  if (timestamp === null) return 'NO_DATA';
  if (now - timestamp > Number(value.staleAfterMs) || now - timestamp > STALE_AFTER_MS) return 'UNAVAILABLE';
  return 'AVAILABLE';
}

export function buildCpsServiceCatalog({ cps = {}, telemetry = null, historyStatus = 'NO_DATA' } = {}) {
  const cpsId = normalizeId(cps?.id || cps?.cpsId || '');
  const hasAasDescription = Boolean(cps?.aasMetadata?.id && (cps?.aasDescription || cps?.manufacturer || cps?.assetType));
  const telemetryIdentityMatches = Boolean(telemetry?.cpsId) && normalizeId(telemetry.cpsId) === cpsId;
  const safeTelemetry = !telemetryIdentityMatches ? 'NO_DATA' : classifyEvidence(telemetry);
  const oee = isObject(cps?.oee) ? cps.oee : {};
  const oeeMetricsPresent = ['availability', 'performance', 'quality', 'value', 'oee', 'current']
    .some((key) => finite(oee[key]));
  const oeeStatus = oeeMetricsPresent ? classifyEvidence(oee) : 'NO_DATA';
  const health = isObject(cps?.health) ? cps.health : {};
  const healthLabel = String(health.label || health.healthLabel || health.state || '').toUpperCase();
  const healthHasEvidence = finite(health.score) || finite(health.healthScore) ||
    (Boolean(healthLabel) && !['UNKNOWN', 'NOT_COMPUTED', 'INSUFFICIENT_EVIDENCE'].includes(healthLabel));
  const healthStatus = healthHasEvidence ? classifyEvidence(health) : 'NO_DATA';
  const datasheet = cps?.documents?.datasheetPdf ?? cps?.datasheetPdf ?? null;
  const hasDatasheet = typeof datasheet === 'string' && /^https:\/\//i.test(datasheet.trim());

  const entries = [
    { id: 'description', name: 'Description', category: 'Asset information', description: 'Description and identity read from the registered AAS.', source: 'AAS metadata', status: hasAasDescription ? 'AVAILABLE' : 'NO_DATA', action: 'details' },
    { id: 'data', name: 'Data', category: 'Telemetry', description: 'Latest CPS telemetry received by the ACSM; experimental and synthetic evidence is excluded.', source: 'CPS-scoped live telemetry', status: safeTelemetry, action: 'details' },
    { id: 'history', name: 'History', category: 'Lifecycle records', description: 'Persisted lifecycle events filtered to this CPS; read-only.', source: 'Persisted Plug Phase log', status: historyStatus, action: 'history' },
    { id: 'oee', name: 'OEE', category: 'Performance', description: 'Existing OEE indicators only; no values are calculated in the panel.', source: 'CPS OEE evidence', status: oeeStatus, action: 'details' },
    { id: 'health', name: 'Health', category: 'Condition monitoring', description: 'Existing CPS health evidence; no health score is synthesized in the panel.', source: 'CPS health evidence', status: healthStatus, action: 'details' },
    { id: 'datasheet', name: 'Datasheet', category: 'Documentation', description: 'A published datasheet explicitly associated with this AAS.', source: 'AAS Documents submodel', status: hasDatasheet ? 'AVAILABLE' : 'NO_DATA', action: 'datasheet' },
    { id: 'data-publication', name: 'Data Publication', category: 'Interoperability', description: 'Review and explicitly publish this CPS using the official ACSM resources[] flow.', source: 'Official ACSM Data Publication flow', status: 'AVAILABLE', action: 'data-publication' },
  ];

  return entries.map((entry) => ({ ...entry, cpsId }));
}

export const CPS_SERVICE_IDS = SERVICE_IDS;
