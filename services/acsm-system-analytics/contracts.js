export const MANAGED_CPS_IDS = Object.freeze(['cpslai1', 'cpslai2', 'cpslai3']);
export const SYSTEM_ANALYTICS_TOPICS = Object.freeze({
  oee: Object.freeze(MANAGED_CPS_IDS.map((id) => `${id}/oee`)),
  status: Object.freeze(MANAGED_CPS_IDS.map((id) => `${id}/status`)),
  cognitive: Object.freeze(MANAGED_CPS_IDS.map((id) => `acsm/${id}/learning`)),
  ppuConfirmation: Object.freeze(MANAGED_CPS_IDS.map((id) => `${id}/ppu/events`)),
  // The only lifecycle projection contract currently published by ACSM.
  // CPS-LAI-02/03 are intentionally not inferred to have equivalent topics.
  lifecycle: Object.freeze(['acsm/cpslai1/lifecycle']),
});
export const ALL_SYSTEM_ANALYTICS_TOPICS = Object.freeze(Object.values(SYSTEM_ANALYTICS_TOPICS).flat());

export const classifySystemAnalyticsTopic = (topic) => {
  for (const [kind, topics] of Object.entries(SYSTEM_ANALYTICS_TOPICS)) if (topics.includes(topic)) return kind;
  return null;
};
