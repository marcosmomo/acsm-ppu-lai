function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = (sorted.length - 1) * p;
  const low = Math.floor(rank); const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export function summarize(rows) {
  const values = rows.map((row) => Number(row.elapsedMs)).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return { samples: 0, note: 'No measured samples; percentiles were not calculated.' };
  const started = rows.map((row) => Date.parse(row.timestamp)).filter(Number.isFinite);
  const durationMs = Math.max(1, Math.max(...started) + Math.max(...values) - Math.min(...started));
  const errors = rows.filter((row) => !row.success).length;
  return {
    samples: values.length,
    meanMs: values.reduce((sum, value) => sum + value, 0) / values.length,
    medianMs: percentile(values, 0.5), p90Ms: percentile(values, 0.9),
    p95Ms: percentile(values, 0.95), p99Ms: percentile(values, 0.99),
    minMs: values[0], maxMs: values.at(-1),
    throughputPerSecond: values.length / (durationMs / 1000),
    errorRate: errors / values.length,
    durationMs,
    note: values.length < 30 ? 'Exploratory sample only; no statistical precision is claimed.' : null,
  };
}
