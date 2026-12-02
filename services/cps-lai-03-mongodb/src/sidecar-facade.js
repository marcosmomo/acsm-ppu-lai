import {
  createCpsLaiSidecarRoutes,
  loadOfficialCpsLaiAas,
  loadSnapshotPolicy,
} from '../../cps-lai-01-mongodb/src/sidecar-facade.js';

export const CPSLAI3_EQUIPMENT_TYPE = 'cpslai3';

export function loadOfficialCpsLai3Aas(options = {}) {
  return loadOfficialCpsLaiAas(CPSLAI3_EQUIPMENT_TYPE, options);
}

export function loadCpsLai3SnapshotPolicy(env = process.env) {
  return loadSnapshotPolicy(env, 'CPSLAI3');
}

export function createCpsLai3SidecarRoutes(options = {}) {
  return createCpsLaiSidecarRoutes({
    ...options,
    equipmentType: CPSLAI3_EQUIPMENT_TYPE,
    envPrefix: 'CPSLAI3',
  });
}
