export const FEDERATED_CPS_RESOURCES = Object.freeze([
  Object.freeze({
    id: 'operational-data',
    name: 'Operational Data',
    description: 'Validated current operational snapshot exposed by the CPS read-only facade.',
    purpose: 'Inspect the most recent eligible physical operational evidence.',
    consumable: true,
  }),
  Object.freeze({
    id: 'cognitive-knowledge',
    name: 'Cognitive Knowledge',
    description: 'Sanitized knowledge records produced by the CPS cognitive services.',
    purpose: 'Review derived CPS knowledge without exposing raw payloads.',
    consumable: false,
  }),
  Object.freeze({
    id: 'lifecycle-events',
    name: 'Lifecycle Events',
    description: 'Read-only lifecycle event history for the selected CPS.',
    purpose: 'Review CPS lifecycle activity and outcomes.',
    consumable: false,
  }),
  Object.freeze({
    id: 'hcm-episodes',
    name: 'HCM Episodes',
    description: 'Sanitized human-centric manufacturing episode summaries.',
    purpose: 'Inspect eligible HCM episode evidence without private human content.',
    consumable: false,
  }),
  Object.freeze({
    id: 'hcm-knowledge',
    name: 'HCM Knowledge',
    description: 'Sanitized HCM knowledge associated with the selected CPS.',
    purpose: 'Review eligible HCM knowledge without curation history or raw content.',
    consumable: false,
  }),
]);

export const DEFAULT_FEDERATED_CPS_RESOURCE_ID = 'operational-data';

export function federatedCpsResource(resourceId) {
  return FEDERATED_CPS_RESOURCES.find((resource) => resource.id === resourceId) || FEDERATED_CPS_RESOURCES[0];
}
