const freeze = (value) => Object.freeze(value);

export const COGNITIVE_READINESS = freeze({
  CONFIGURED: 'CONFIGURED',
  IMPLEMENTED: 'IMPLEMENTED',
  PHYSICALLY_VALIDATED: 'PHYSICALLY_VALIDATED',
  INSUFFICIENT_EVIDENCE: 'INSUFFICIENT_EVIDENCE',
  MAPPING_UNCONFIRMED: 'MAPPING_UNCONFIRMED',
  DISABLED: 'DISABLED',
});

const topics = (cpsId) => freeze({
  telemetry: `${cpsId}/data`, status: `${cpsId}/status`, oee: `${cpsId}/oee`, health: `${cpsId}/health`,
  learning: `acsm/${cpsId}/learning`, reasoning: `acsm/${cpsId}/reasoning`,
  prediction: `acsm/${cpsId}/prediction`, recommendation: `acsm/${cpsId}/recommendation`,
});

const conservativeMechanisms = () => freeze({
  health: freeze({ readiness: 'MAPPING_UNCONFIRMED', enabled: false, reason: 'Physical sequence and health criteria are not confirmed.' }),
  learning: freeze({ readiness: 'IMPLEMENTED', enabled: true, validation: 'SYNTHETIC_ONLY', reason: 'Generic qualified OEE statistics; no transferred CPS-LAI-01 references.' }),
  reasoning: freeze({ readiness: 'IMPLEMENTED', enabled: true, validation: 'SYNTHETIC_ONLY', reason: 'Analytical comparison only; no mechanical diagnosis.' }),
  prediction: freeze({ readiness: 'DISABLED', enabled: false, validation: 'TARGET_UNCONFIRMED', reason: 'No physically qualified prediction target is confirmed.' }),
  recommendation: freeze({ readiness: 'DISABLED', enabled: false, reason: 'No physical recommendation is emitted without a confirmed target and evidence semantics.' }),
  selectiveGovernance: freeze({ readiness: 'CONFIGURED', enabled: true, advisoryOnly: true }),
  humanReview: freeze({ readiness: 'CONFIGURED', enabled: true, automaticPersistence: false }),
  hcm: freeze({ readiness: 'CONFIGURED', enabled: true, automaticOperationalPromotion: false }),
  historicalReplay: freeze({ readiness: 'CONFIGURED', enabled: false, reason: 'No replay is authorized in architecture preparation.' }),
});

export const COGNITIVE_PROFILES = freeze({
  cpslai1: freeze({
    profileVersion: 'ACSM_COGNITIVE_PROFILE_V1', cpsId: 'cpslai1', displayName: 'CPS-LAI-01 — Distribution', capability: 'Material Distribution',
    aas: 'cps-defs/cps-lai-01-aas-acsm-compatible-revised.json', governableAction: 'ADJUST_TRANSPORT_SPEED',
    service: freeze({ enabledByDefault: false, implementation: 'REFERENCE_EXISTING_SERVICE', envFlag: 'CPSLAI1_PHYSICAL_LEARNING_ENABLED' }),
    evidence: freeze({ physicalMapping: 'PHYSICALLY_VALIDATED', sequence: freeze(['PieceAtEntry', 'PieceAtMiddle', 'PieceAtExit']), qualitySemantics: 'EXPERIMENTAL_PROXY' }),
    variables: freeze(['OEE', 'Availability', 'Performance', 'Quality proxy', 'qualified sequence duration', 'communication state']),
    predictiveTarget: freeze({ status: 'PHYSICALLY_VALIDATED', name: 'qualified physical sequence duration', modes: freeze(['PRE_CYCLE_FORECAST', 'IN_CYCLE_ESTIMATE']) }),
    mechanisms: freeze({
      health: freeze({ readiness: 'PHYSICALLY_VALIDATED', enabled: true }), learning: freeze({ readiness: 'PHYSICALLY_VALIDATED', enabled: true }),
      reasoning: freeze({ readiness: 'PHYSICALLY_VALIDATED', enabled: true }), prediction: freeze({ readiness: 'PHYSICALLY_VALIDATED', enabled: true }),
      recommendation: freeze({ readiness: 'PHYSICALLY_VALIDATED', enabled: true, advisoryOnly: true }), selectiveGovernance: freeze({ readiness: 'IMPLEMENTED', enabled: true, advisoryOnly: true }),
      humanReview: freeze({ readiness: 'IMPLEMENTED', enabled: true }), hcm: freeze({ readiness: 'IMPLEMENTED', enabled: true }), historicalReplay: freeze({ readiness: 'IMPLEMENTED', enabled: false }),
    }),
    topics: topics('cpslai1'), checkpointPath: 'services/cps-lai-01-cognitive/data/physical-learning.checkpoint.json', knowledgeNamespace: 'cpslai1',
  }),
  cpslai2: freeze({
    profileVersion: 'ACSM_COGNITIVE_PROFILE_V1', cpsId: 'cpslai2', displayName: 'CPS-LAI-02 — Joining', capability: 'Joining',
    aas: 'cps-defs/cps-lai-02-aas-acsm-compatible-revised.json', governableAction: 'ADJUST_JOINING_FORCE',
    service: freeze({ enabledByDefault: false, implementation: 'EXPERIMENTAL_COMMON_RUNTIME', envFlag: 'CPSLAI2_COGNITIVE_ENABLED' }),
    evidence: freeze({ physicalMapping: 'MAPPING_UNCONFIRMED', confirmedStructuralSignals: freeze(['OperatingMode']), pendingSignals: freeze(['PieceAtEntry', 'PiecePositioned', 'PieceAtExit', 'JoiningReady', 'JoiningActive', 'JoiningCompleted', 'JoiningError', 'JoiningForce', 'JoiningPressure']), sequence: null }),
    variables: freeze(['qualified OEE envelope when explicitly supplied']), predictiveTarget: freeze({ status: 'MAPPING_UNCONFIRMED', name: null, modes: freeze([]) }),
    mechanisms: conservativeMechanisms(), topics: topics('cpslai2'), checkpointPath: 'services/cps-lai-02-cognitive/data/learning.checkpoint.json', knowledgeNamespace: 'cpslai2',
  }),
  cpslai3: freeze({
    profileVersion: 'ACSM_COGNITIVE_PROFILE_V1', cpsId: 'cpslai3', displayName: 'CPS-LAI-03 — Sorting', capability: 'Sorting',
    aas: 'cps-defs/cps-lai-03-aas-acsm-compatible-revised.json', governableAction: 'ADJUST_SORTING_THRESHOLD',
    service: freeze({ enabledByDefault: false, implementation: 'EXPERIMENTAL_COMMON_RUNTIME', envFlag: 'CPSLAI3_COGNITIVE_ENABLED' }),
    evidence: freeze({ physicalMapping: 'MAPPING_UNCONFIRMED', confirmedStructuralSignals: freeze(['OperatingMode']), pendingSignals: freeze(['PieceAtEntry', 'PieceAtExit', 'SortingReady', 'SortingActive', 'SortingCompleted', 'SortingError', 'ClassificationResult', 'SortingDestination', 'SortingThreshold']), sequence: null }),
    variables: freeze(['qualified OEE envelope when explicitly supplied']), predictiveTarget: freeze({ status: 'MAPPING_UNCONFIRMED', name: null, modes: freeze([]) }),
    mechanisms: conservativeMechanisms(), topics: topics('cpslai3'), checkpointPath: 'services/cps-lai-03-cognitive/data/learning.checkpoint.json', knowledgeNamespace: 'cpslai3',
  }),
});

export const getCognitiveProfile = (cpsId) => COGNITIVE_PROFILES[String(cpsId || '').toLowerCase()] || null;

export const buildCognitiveRuntimePlan = (cpsId) => {
  const profile = getCognitiveProfile(cpsId);
  if (!profile) throw new Error(`Unknown cognitive profile: ${cpsId}`);
  return freeze({
    cpsId: profile.cpsId, profileVersion: profile.profileVersion, enabledByDefault: false,
    topics: profile.topics, checkpointPath: profile.checkpointPath, knowledgeNamespace: profile.knowledgeNamespace,
    mechanisms: freeze(Object.fromEntries(Object.entries(profile.mechanisms).map(([name, mechanism]) => [name, freeze({ enabled: mechanism.enabled, readiness: mechanism.readiness })]))),
    safety: freeze({ publishesCommands: false, automaticHcmPromotion: false, dataSpacePublication: false }),
  });
};
