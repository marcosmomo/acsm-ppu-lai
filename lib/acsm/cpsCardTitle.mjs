const MANAGED_CPS_IDS = new Set(['cpslai1', 'cpslai2', 'cpslai3']);

const normalizeId = (value) => {
  const compact = String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const match = compact.match(/^cpslai0*([123])$/);
  return match ? `cpslai${match[1]}` : compact;
};

export function formatCpsCardTitle({ cpsId, name }) {
  const original = String(name ?? '').trim();
  if (!original || !MANAGED_CPS_IDS.has(normalizeId(cpsId))) return original;

  const simplified = original.replace(
    /^\s*CPS\s*[-_ ]?\s*LAI\s*[-_ ]?\s*0?[123]\s*(?:[-–—:]\s*)/i,
    ''
  ).trim();

  return simplified || original;
}
