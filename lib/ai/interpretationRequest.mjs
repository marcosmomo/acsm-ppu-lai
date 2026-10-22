const VOLATILE_KEYS = new Set([
  'ts',
  'timestamp',
  'generatedAt',
  'updatedAt',
  'lastUpdate',
  'aiLastUpdate',
  'sourceTimestamps',
  'resetEvents',
]);

const normalize = (value) => {
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === 'number' && Number.isFinite(value)) return Number(value.toFixed(2));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => !VOLATILE_KEYS.has(key))
      .sort()
      .map((key) => [key, normalize(value[key])])
  );
};

export const buildInterpretationSignature = ({ level, contextType, language, outputType, knowledgePackage }) => {
  if (!knowledgePackage || typeof knowledgePackage !== 'object' || Array.isArray(knowledgePackage) || !Object.keys(knowledgePackage).length) return '';
  return JSON.stringify(normalize({ level, contextType, language, outputType, knowledgePackage }));
};
