export const toDisplayNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

export const formatStoredPercentage = (value, fallback = 'NO_DATA') => {
  const numeric = toDisplayNumber(value);
  return numeric === null ? fallback : `${(numeric * 100).toFixed(1)}%`;
};
