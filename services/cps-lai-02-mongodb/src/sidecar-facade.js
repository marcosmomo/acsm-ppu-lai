import {
  createCpsLaiSidecarRoutes,
  loadOfficialCpsLaiAas,
  loadSnapshotPolicy,
} from '../../cps-lai-01-mongodb/src/sidecar-facade.js';

export const CPSLAI2_EQUIPMENT_TYPE = 'cpslai2';

export function loadOfficialCpsLai2Aas(options = {}) {
  return loadOfficialCpsLaiAas(CPSLAI2_EQUIPMENT_TYPE, options);
}

export function loadCpsLai2SnapshotPolicy(env = process.env) {
  return loadSnapshotPolicy(env, 'CPSLAI2');
}

export function createCpsLai2SidecarRoutes(options = {}) {
  return createCpsLaiSidecarRoutes({
    ...options,
    equipmentType: CPSLAI2_EQUIPMENT_TYPE,
    envPrefix: 'CPSLAI2',
  });
}
