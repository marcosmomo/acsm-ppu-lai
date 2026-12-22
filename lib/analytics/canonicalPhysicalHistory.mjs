import {
  createPhysicalAnalyticsState,
  summarizePhysicalAnalytics
} from './cpsLai1PhysicalAnalytics.mjs';

const TOPIC_SUFFIX = {
  oee: 'oee',
  health: 'health',
  telemetry: 'data',
  operational_state: 'status'
};

const iso = value => {
  const ms = value ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

const within = (value, range) => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;

  const from = range?.from ? Date.parse(range.from) : -Infinity;
  const to = range?.to ? Date.parse(range.to) : Infinity;

  return time >= from && time <= to;
};

export function buildCanonicalHistoricalAnalytics(
  records = [],
  cpsId,
  range = {}
) {
  const state = createPhysicalAnalyticsState({ maxSamples: 1000 });

  const oeeSamples = new Map();
  const healthSamples = new Map();
  const sequences = new Map();
  const acceptedCounts = {};

  if (!['cpslai2', 'cpslai3'].includes(cpsId)) {
    return {
      state,
      summary: summarizePhysicalAnalytics(state),
      acceptedRecords: 0,
      acceptedCounts
    };
  }

  let acceptedRecords = 0;

  for (const record of records) {
    const p = record?.payload || {};
    const kind = record?.recordType;
    const suffix = TOPIC_SUFFIX[kind];

    if (!suffix) continue;

    if (
      record.cpsId !== cpsId ||
      p.cpsId !== cpsId ||
      record.topic !== `${cpsId}/${suffix}` ||
      p.evidenceOrigin !== 'PHYSICAL_OPCUA' ||
      !within(record.sourceTimestamp, range)
    ) continue;

    const provenance = JSON.stringify({
      source: p.source,
      producer: p.producerComponent,
      provenance: record.provenance
    });

    if (/SYNTHETIC|EMULAT|DEMO|REPLAY/i.test(provenance)) continue;

    if (kind === 'oee') {
      const op = p.operationalOee;
      const values = op?.oee || {};
      const at = iso(op?.validity?.calculatedAt);

      if (
        op?.cpsId !== cpsId ||
        op?.calculationType !== 'OPERATIONAL_OEE_PROXY' ||
        op?.validity?.evidenceCurrent !== true ||
        !op?.lastQualifiedSequenceId ||
        !at ||
        !within(at, range) ||
        ![values.current, values.availability,
          values.performance, values.quality]
          .every(v => Number.isFinite(v) && v >= 0 && v <= 1)
      ) continue;

      const id = `${op.lastQualifiedSequenceId}|${at}`;

      if (!oeeSamples.has(id)) {
        oeeSamples.set(id, {
          id,
          timestamp: at,
          oee: values.current,
          availability: values.availability,
          performance: values.performance,
          quality: values.quality
        });
      }
    }

    if (kind === 'health') {
      const at = iso(p.lastValidAt ?? p.calculatedAt);

      if (
        p.healthType !== 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH' ||
        p.method !== 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1' ||
        p.validity?.evidenceCurrent !== true ||
        !Number.isFinite(p.score) ||
        p.score < 0 ||
        p.score > 100 ||
        !at ||
        !within(at, range)
      ) continue;

      if (!healthSamples.has(at)) {
        healthSamples.set(at, {
          id: at,
          timestamp: at,
          score: p.score,
          coverage: p.criteria?.coverage?.ratio ?? null
        });
      }

      for (const criterion of p.criteria?.evaluated || []) {
        const checks = criterion.temporalChecks || {};
        const completedAt = iso(criterion.completedAt);

        if (
          criterion.id !== 'QUALIFIED_PRODUCTIVE_SEQUENCE' ||
          criterion.state !== 'CONFORMING' ||
          !criterion.sequenceId ||
          !Number.isFinite(criterion.durationMs) ||
          criterion.durationMs <= 0 ||
          checks.ordered !== true ||
          checks.durationConsistent !== true ||
          !completedAt ||
          !within(completedAt, range)
        ) continue;

        if (!sequences.has(criterion.sequenceId)) {
          sequences.set(criterion.sequenceId, {
            id: criterion.sequenceId,
            timestamp: completedAt,
            durationMs: criterion.durationMs
          });
        }
      }
    }

    if (kind === 'telemetry' && !p.evidence) continue;
    if (kind === 'operational_state' && !p.operationalStateEvidence) continue;

    acceptedRecords++;
    acceptedCounts[kind] = (acceptedCounts[kind] || 0) + 1;
  }

  const ordered = map => [...map.values()]
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .slice(-state.maxSamples);

  state.oeeSamples = ordered(oeeSamples);
  state.healthSamples = ordered(healthSamples);
  state.qualifiedSequenceCycles = ordered(sequences);

  return {
    state,
    summary: summarizePhysicalAnalytics(state),
    acceptedRecords,
    acceptedCounts
  };
}