const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

const objectOrEmpty = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

const finite = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const compact = (value) =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== '')
  );

const timestamp = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const numeric = Number(value);
  const parsed = Number.isFinite(numeric) ? numeric : Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

export const normalizeCpsLai1Health = (input) => {
  const health = objectOrEmpty(input);
  const value = finite(firstPresent(health.value, health.score, health.healthScore, health.health));
  const state = firstPresent(health.state, health.label, health.healthState, health.healthLabel, health.status);
  if (value === null && state === undefined) return null;

  const provenance = normalizeCognitiveProvenance({
    ...health,
    source: firstPresent(health.source, health.origin),
    reference: firstPresent(health.reference, health.evidence?.reference),
    confidence: firstPresent(health.confidence, health.evidence?.confidence),
  });

  return compact({
    value,
    state,
    timestamp: timestamp(firstPresent(health.timestamp, health.ts, health.lastUpdate)),
    provenance,
  });
};

export const normalizeCpsLai1Prediction = (input) => {
  const prediction = objectOrEmpty(input);
  const state = String(prediction.state || '').trim().toLowerCase();
  if (state && state !== 'generated' && state !== 'available' && state !== 'ready') return null;

  const expected = objectOrEmpty(prediction.expected);
  const values = compact({
    oee: finite(firstPresent(expected.oee, prediction.expectedOEE, prediction.expectedOee, prediction.forecastOEE)),
    availability: finite(firstPresent(expected.availability, prediction.expectedAvailability)),
    performance: finite(firstPresent(expected.performance, prediction.expectedPerformance)),
    quality: finite(firstPresent(expected.quality, prediction.expectedQuality)),
  });
  if (!Object.keys(values).length) return null;

  const evidenceReferences = firstPresent(
    prediction.evidenceReferences,
    prediction.evidence,
    prediction.references,
    prediction.historicalWindow
  );

  return compact({
    state: state || 'generated',
    method: prediction.method,
    horizon: prediction.horizon,
    horizonMs: finite(prediction.horizonMs),
    expected: values,
    confidence: finite(prediction.confidence),
    risk: prediction.risk,
    historicalWindow: prediction.historicalWindow,
    evidenceReferences,
  });
};
import { normalizeCognitiveProvenance } from './cognitiveProvenance.mjs';
