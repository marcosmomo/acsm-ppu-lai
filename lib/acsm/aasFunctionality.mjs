const text = (value) => String(value ?? '').trim();

const references = (semanticId) => {
  if (!semanticId) return [];
  const keys = Array.isArray(semanticId.keys) ? semanticId.keys : [];
  return keys.map((key) => text(key?.value)).filter(Boolean);
};

const localizedDescription = (element) => {
  const descriptions = Array.isArray(element?.description) ? element.description : [];
  return text(descriptions.find((entry) => entry?.language === 'en')?.text || descriptions[0]?.text);
};

const properties = (collection) => Object.fromEntries(
  (Array.isArray(collection?.value) ? collection.value : [])
    .filter((element) => element?.modelType === 'Property' && element?.idShort)
    .map((element) => [element.idShort, element.value])
);

const declaration = ({ element, submodel, name, description = '', status = null }) => ({
  id: text(element?.idShort),
  name: text(name || element?.idShort),
  description: text(description || localizedDescription(element)),
  aasReference: `${text(submodel?.id)}#${text(element?.idShort)}`,
  sourceSubmodel: text(submodel?.idShort),
  sourceSubmodelId: text(submodel?.id),
  semanticReferences: [
    ...references(submodel?.semanticId),
    ...references(element?.semanticId),
    ...(Array.isArray(element?.supplementalSemanticIds)
      ? element.supplementalSemanticIds.flatMap(references)
      : []),
  ],
  declarationState: 'DECLARED_ONLY',
  operationalValidation: status && /^(PHYSICALLY_VALIDATED|OPERATIONALLY_VALIDATED)$/i.test(text(status))
    ? text(status)
    : 'NOT_OPERATIONALLY_VALIDATED',
  declaredStatus: status ? text(status) : null,
});

export function extractAasFunctionalities(document) {
  const submodel = (Array.isArray(document?.submodels) ? document.submodels : [])
    .find((candidate) => candidate?.idShort === 'Capabilities');
  if (!submodel) return [];

  const result = [];
  for (const element of Array.isArray(submodel.submodelElements) ? submodel.submodelElements : []) {
    if (element?.modelType === 'SubmodelElementCollection') {
      const values = properties(element);
      result.push(declaration({
        element,
        submodel,
        name: values.Name || element.idShort,
        description: values.Description,
        status: values.Status || values.AvailabilityStatus || null,
      }));
      continue;
    }

    if (element?.modelType !== 'Property') continue;
    const value = text(element.value);
    const isPrimaryCapability = element.idShort === 'PrimaryCapability' && value;
    const isExplicitBooleanCapability = /^(true|false)$/i.test(value);
    if (!isPrimaryCapability && !isExplicitBooleanCapability) continue;

    result.push(declaration({
      element,
      submodel,
      name: isPrimaryCapability ? value : element.idShort,
      status: isExplicitBooleanCapability && value.toLowerCase() === 'false' ? 'DECLARED_UNAVAILABLE' : null,
    }));
  }
  return result;
}
