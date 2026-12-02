const text = (value) => String(value ?? '').trim();

const PLACEHOLDER = /^(?:field[ _-]*confirmation[ _-]*required|not[ _-]*defined|not[ _-]*available|unknown|n\/?a|tbd|null|-+)$/i;

const validNamesid = (entry) => {
  const value = text(entry?.namesid);
  return value && !PLACEHOLDER.test(value) ? value : null;
};

const validStandardDescription = (entry) => {
  const value = text(entry?.text);
  return value && !PLACEHOLDER.test(value) ? value : null;
};

export function extractAasAssetDescription(document) {
  const shell = Array.isArray(document?.assetAdministrationShells)
    ? document.assetAdministrationShells[0]
    : null;
  const descriptions = Array.isArray(shell?.description) ? shell.description : [];

  // `namesid` is a project-specific extension, not a standardized AAS field.
  const preferredIndex = descriptions.findIndex(
    (entry) => text(entry?.language).toLowerCase() === 'pt-br' && validNamesid(entry)
  );
  const selectedIndex = preferredIndex >= 0
    ? preferredIndex
    : descriptions.findIndex((entry) => validNamesid(entry));

  if (selectedIndex >= 0) {
    return {
      description: validNamesid(descriptions[selectedIndex]),
      source: `assetAdministrationShells[0]/description[${selectedIndex}]/namesid`,
    };
  }

  const standardPreferredIndex = descriptions.findIndex(
    (entry) => text(entry?.language).toLowerCase() === 'pt-br' && validStandardDescription(entry)
  );
  const standardIndex = standardPreferredIndex >= 0
    ? standardPreferredIndex
    : descriptions.findIndex((entry) => validStandardDescription(entry));

  if (standardIndex < 0) return { description: null, source: null };

  return {
    description: validStandardDescription(descriptions[standardIndex]),
    source: `assetAdministrationShells[0]/description[${standardIndex}]/text`,
  };
}
