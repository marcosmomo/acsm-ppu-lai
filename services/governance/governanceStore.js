import fs from 'fs';
import path from 'path';
import {
  GOVERNANCE_ACTION_STATUS,
  GOVERNANCE_DECISION,
  GOVERNANCE_STATUS,
  approveGovernanceProfileSnapshot,
  buildGovernanceProfileResponse,
  buildGovernanceProfileId,
  buildGovernanceProfile,
  evaluateGovernancePolicy,
  getGovernableActionPolicy,
  normalizeGovernanceStatus,
} from '../../lib/governance/policies.js';
import { getHcmFacade } from '../../lib/acsm/hcmFacade.mjs';
import { withGovernanceFileLock, withGovernanceFileLockSync } from '../../lib/governance/governanceFileLock.mjs';
import { executeGovernedAction } from './governedActionExecutor.js';
import { buildGovernanceDecisionPpuEvent } from '../../lib/acsm/ppuEventBuilder.mjs';
import {
  enqueuePpuOutbox,
  markPpuOutboxFailed as markFailed,
  markPpuOutboxPublished as markPublished,
  normalizePpuOutbox,
  sanitizeOutboxError,
} from '../../lib/acsm/ppuOutbox.mjs';

const DEFAULT_STORE = { profiles: {}, profileVersions: {}, pendingActions: {}, history: [], ppuOutbox: {}, hcmOutbox: {} };

const storePath = () =>
  process.env.GOVERNANCE_STORE_PATH || path.join(process.cwd(), 'data', 'governance-store.json');
export const getGovernanceStorePath = () => path.resolve(storePath());

const clone = (value) => {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
};

const nowIso = () => new Date().toISOString();
const normalizeCpsKey = (cpsId) => String(cpsId || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

const getProfileVersion = (profile) => Math.max(1, Number(profile?.profileVersion) || 1);

const sortProfilesByVersion = (profiles = []) =>
  [...profiles].sort((a, b) => getProfileVersion(a) - getProfileVersion(b));

const getLatestProfile = (profiles = []) => sortProfilesByVersion(profiles).at(-1) || null;

const EDITABLE_GOVERNANCE_ACTIONS = new Set([
  'ADJUST_WELDING_CURRENT',
  'ADJUST_INSPECTION_THRESHOLD',
  'ADJUST_TRANSPORT_SPEED',
  'ADJUST_JOINING_FORCE',
  'ADJUST_SORTING_THRESHOLD',
]);

const normalizeProfileVersions = (profiles = {}, profileVersions = {}) => {
  const normalized = {};

  Object.entries(profileVersions && typeof profileVersions === 'object' ? profileVersions : {})
    .forEach(([key, versions]) => {
      const normalizedKey = normalizeCpsKey(key);
      if (!normalizedKey) return;
      normalized[normalizedKey] = sortProfilesByVersion(
        (Array.isArray(versions) ? versions : []).filter(Boolean)
      );
    });

  Object.entries(profiles && typeof profiles === 'object' ? profiles : {}).forEach(([key, profile]) => {
    const normalizedKey = normalizeCpsKey(key || profile?.cpsId);
    if (!normalizedKey || !profile) return;
    const versions = normalized[normalizedKey] || [];
    const exists = versions.some(
      (item) =>
        item?.profileId === profile.profileId ||
        getProfileVersion(item) === getProfileVersion(profile)
    );
    normalized[normalizedKey] = sortProfilesByVersion(exists ? versions : [...versions, profile]);
  });

  return normalized;
};

const normalizeStore = (store = {}) => {
  const profileVersions = normalizeProfileVersions(store.profiles, store.profileVersions);
  const profiles = {};

  Object.entries(profileVersions).forEach(([key, versions]) => {
    // The explicit pointer is the effective profile. A newer policy revision
    // remains pending and must not become active merely because it has a higher version.
    const effective = store.profiles?.[key];
    const latestApprovedCycleProfile = [...versions].reverse().find((profile) =>
      profile?.revisionType !== 'POLICY_REVISION'
    );
    const resolved = effective || latestApprovedCycleProfile || getLatestProfile(versions);
    if (resolved) profiles[key] = resolved;
  });

  return {
    profiles,
    profileVersions,
    pendingActions:
      store.pendingActions && typeof store.pendingActions === 'object' ? store.pendingActions : {},
    history: Array.isArray(store.history) ? store.history : [],
    ppuOutbox: normalizePpuOutbox(store.ppuOutbox),
    hcmOutbox: store.hcmOutbox && typeof store.hcmOutbox === 'object' ? store.hcmOutbox : {},
  };
};

const readStore = () => {
  try {
    const file = storePath();
    if (!fs.existsSync(file)) return clone(DEFAULT_STORE);
    return normalizeStore(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch {
    return clone(DEFAULT_STORE);
  }
};

const writeStore = (store) => {
  const normalized = normalizeStore(store);
  const file = getGovernanceStorePath();
  return withGovernanceFileLockSync(file, () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporaryFile = `${file}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(temporaryFile, `${JSON.stringify(normalized, null, 2)}\n`, 'utf-8');
      fs.renameSync(temporaryFile, file);
    } catch (error) {
      try {
        if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
      } catch {
        // Preserve the original storage failure; temporary cleanup is best effort.
      }
      throw error;
    }
    return clone(normalized);
  });
};

export const enqueuePpuOutboxEvent = (ppuEvent) => {
  const store = readStore();
  const result = enqueuePpuOutbox(store, ppuEvent);
  if (!result.duplicate) writeStore(store);
  return result;
};

export const listPpuOutboxEvents = () =>
  Object.values(readStore().ppuOutbox || {}).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

export const markPpuOutboxEventPublished = (eventId, options = {}) => {
  const store = readStore();
  const entry = markPublished(store, eventId, options);
  writeStore(store);
  return entry;
};

export const markPpuOutboxEventFailed = (eventId, error, options = {}) => {
  const store = readStore();
  const entry = markFailed(store, eventId, error, options);
  writeStore(store);
  return entry;
};

export const ppuOutboxRepository = {
  list: listPpuOutboxEvents,
  markPublished: markPpuOutboxEventPublished,
  markFailed: markPpuOutboxEventFailed,
};

const recordHistory = (store, event) => {
  const entry = {
    id: `gov_hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: nowIso(),
    ...event,
  };
  store.history = [entry, ...(store.history || [])].slice(0, 500);
  return entry;
};

const queueHcmGovernanceEvent = (store, eventType, content = {}) => {
  // Governance history is canonical. HCM events must reference a legitimate
  // episode; never synthesize one just to mirror a governance audit record.
  const historyId = content.id || `${eventType}-${content.actionId || content.profileId || content.cpsId || 'governance'}`;
  const eventId = `gov-${String(historyId).replace(/[^a-z0-9_-]/gi, '-')}`;
  store.hcmOutbox ||= {};
  if (!content.episodeId) {
    store.hcmOutbox[eventId] ||= {
      eventId,
      status: 'skipped',
      reason: 'HCM_EPISODE_NOT_PROVIDED',
      createdAt: nowIso(),
      eventType,
      historyId,
    };
    return { status: store.hcmOutbox[eventId].status, eventId, reason: store.hcmOutbox[eventId].reason };
  }
  if (!store.hcmOutbox[eventId]) {
    store.hcmOutbox[eventId] = {
      eventId,
      status: 'pending',
      attempts: 0,
      createdAt: nowIso(),
      payload: {
        eventId,
        episodeId: content.episodeId,
        source: 'acsm1',
        eventType,
        content: { eventType: String(eventType || '').toUpperCase(), ...content },
      },
    };
  }
  return { status: store.hcmOutbox[eventId].status, eventId };
};

const deliverHcmGovernanceEvent = async (store, queued) => {
  if (!queued?.eventId || queued.status === 'skipped') return queued;
  const entry = store.hcmOutbox?.[queued.eventId];
  if (!entry || entry.status === 'delivered') return { status: entry?.status || queued.status, eventId: queued.eventId };
  try {
    const result = await getHcmFacade().registerEvent(entry.payload);
    const latestStore = readStore();
    const latestEntry = latestStore.hcmOutbox?.[entry.eventId] || entry;
    latestEntry.status = 'delivered';
    latestEntry.deliveredAt = nowIso();
    delete latestEntry.lastError;
    latestStore.hcmOutbox[entry.eventId] = latestEntry;
    writeStore(latestStore);
    Object.assign(store, latestStore);
    return { status: 'delivered', eventId: entry.eventId, result };
  } catch (error) {
    const latestStore = readStore();
    const latestEntry = latestStore.hcmOutbox?.[entry.eventId] || entry;
    latestEntry.status = 'pending';
    latestEntry.attempts = (Number(latestEntry.attempts) || 0) + 1;
    latestEntry.lastAttemptAt = nowIso();
    latestEntry.lastError = {
      code: String(error?.code || 'HCM_PERSISTENCE_FAILED').slice(0, 80),
      message: String(error?.message || error).slice(0, 300),
    };
    latestStore.hcmOutbox[entry.eventId] = latestEntry;
    writeStore(latestStore);
    Object.assign(store, latestStore);
    console.error('[GOVERNANCE_HCM_PENDING]', { eventId: entry.eventId, ...latestEntry.lastError });
    return { status: 'pending', eventId: entry.eventId, error: latestEntry.lastError };
  }
};

export async function flushPendingGovernanceHcmEvents() {
  return withGovernanceFileLock(getGovernanceStorePath(), async () => {
    const store = readStore();
    const results = [];
    for (const entry of Object.values(store.hcmOutbox || {}).filter((item) => item.status === 'pending')) {
      results.push(await deliverHcmGovernanceEvent(store, { status: 'pending', eventId: entry.eventId }));
    }
    return results;
  });
}

const recordGovernedActionExecution = (store, action, execution, governanceDecision) => {
  const event = recordHistory(store, {
    eventType: 'GOVERNED_ACTION_EXECUTED',
    actionId: action.actionId || action.governanceActionId || null,
    cpsId: action.cpsId,
    action: action.action,
    requested: action.requestedValue ?? action.variation,
    unit: action.unit || '%',
    governanceDecision,
    episodeId: action.episodeId || null,
    executionStatus: execution.executionStatus,
    executedAt: execution.executedAt,
    previousValue: execution.previousValue,
    newValue: execution.newValue,
    appliedVariation: execution.appliedVariation,
    actionResult: execution.actionResult,
  });
  return { event, hcmQueued: queueHcmGovernanceEvent(store, 'governed_action_executed', event) };
};

const buildLimitDecisions = (autonomousLimit, humanApprovalLimit) => ({
  [`variation <= ${autonomousLimit}%`]: GOVERNANCE_DECISION.ALLOW,
  [`variation > ${autonomousLimit}% and <= ${humanApprovalLimit}%`]:
    GOVERNANCE_DECISION.HUMAN_APPROVAL,
  [`variation > ${humanApprovalLimit}%`]: GOVERNANCE_DECISION.DENY,
});

const normalizeEditableGovernancePolicies = (policies = {}) => {
  const allowedPolicyKeys = new Set(['governableActions', 'recommendation']);
  const invalidPolicyKey = Object.keys(policies || {}).find((key) => !allowedPolicyKeys.has(key));
  if (invalidPolicyKey) {
    const error = new Error('Governance policy field is not editable.');
    error.status = 400;
    error.details = { code: 'GOVERNANCE_POLICY_FIELD_NOT_EDITABLE', field: invalidPolicyKey };
    throw error;
  }

  const hasActions = Object.prototype.hasOwnProperty.call(policies || {}, 'governableActions');
  const actions = Array.isArray(policies?.governableActions) ? policies.governableActions : [];
  const hasRecommendation = Object.prototype.hasOwnProperty.call(policies || {}, 'recommendation');
  const recommendation = String(policies?.recommendation || '').trim().toUpperCase();
  if (hasRecommendation && !['ALLOW', 'DENY'].includes(recommendation)) {
    const error = new Error('Recommendation policy must be ALLOW or DENY.');
    error.status = 400;
    error.details = { code: 'GOVERNANCE_RECOMMENDATION_POLICY_INVALID', recommendation };
    throw error;
  }
  if ((!hasActions || !actions.length) && !hasRecommendation) {
    const error = new Error('No editable governance policies were provided.');
    error.status = 400;
    error.details = { code: 'GOVERNANCE_POLICIES_REQUIRED' };
    throw error;
  }

  const normalizedActions = actions.map((item) => {
    const action = String(item?.action || '').trim().toUpperCase();
    const autonomousLimit = Number(item?.autonomousLimit);
    const humanApprovalLimit = Number(item?.humanApprovalLimit);

    if (!EDITABLE_GOVERNANCE_ACTIONS.has(action)) {
      const error = new Error('Governance policy is not editable.');
      error.status = 400;
      error.details = { code: 'GOVERNANCE_POLICY_NOT_EDITABLE', action };
      throw error;
    }

    if (!Number.isFinite(autonomousLimit) || autonomousLimit < 0) {
      const error = new Error('Autonomous limit must be a number greater than or equal to 0.');
      error.status = 400;
      error.details = { code: 'INVALID_AUTONOMOUS_LIMIT', action };
      throw error;
    }

    if (!Number.isFinite(humanApprovalLimit) || humanApprovalLimit <= autonomousLimit) {
      const error = new Error('Human approval limit must be greater than autonomous limit.');
      error.status = 400;
      error.details = { code: 'INVALID_HUMAN_APPROVAL_LIMIT', action };
      throw error;
    }

    return { action, autonomousLimit, humanApprovalLimit };
  });
  return { actions: normalizedActions, recommendation: hasRecommendation ? recommendation : undefined, hasActions, hasRecommendation };
};

export const ensureGovernanceProfile = (cpsId) => {
  const key = normalizeCpsKey(cpsId);
  if (!key) {
    const error = new Error('cpsId is required.');
    error.status = 400;
    throw error;
  }

  const store = readStore();
  const versions = store.profileVersions[key] || [];
  const effective = store.profiles[key];
  const active = effective?.plugCycleStatus === 'ACTIVE'
    ? effective
    : versions.filter((item) => item?.plugCycleStatus === 'ACTIVE' && item?.revisionType !== 'POLICY_REVISION').at(-1) || null;
  const pendingRevision = versions.filter((item) => item?.revisionType === 'POLICY_REVISION' && item?.status === GOVERNANCE_STATUS.PENDING_APPROVAL && item?.plugCycleId === active?.plugCycleId).at(-1) || null;
  return {
    profile: active,
    activeProfile: active,
    governanceStatus: active?.status || GOVERNANCE_STATUS.NOT_DEFINED,
    profiles: versions,
    history: versions,
    pendingRevision,
    created: false,
  };
};

export const createGovernanceProfileForPlug = async (cpsId, cps = {}, { plugEventId = null } = {}) => {
  const key = normalizeCpsKey(cpsId || cps?.id || cps?.cpsId);
  if (!key) {
    const error = new Error('cpsId is required.');
    error.status = 400;
    throw error;
  }

  const store = readStore();
  const versions = sortProfilesByVersion(store.profileVersions[key] || []);
  const effective = store.profiles[key];
  const active = effective?.plugCycleStatus === 'ACTIVE'
    ? effective
    : versions.filter((profile) => profile?.plugCycleStatus === 'ACTIVE' && profile?.revisionType !== 'POLICY_REVISION').at(-1) || null;
  const eventProfile = plugEventId
    ? versions.find((profile) => profile?.plugEventId === plugEventId) || null
    : null;
  if (active) {
    if (plugEventId && active.plugEventId !== plugEventId) {
      const error = new Error('A different Plug event cannot open a concurrent governance cycle.');
      error.status = 409;
      error.details = {
        code: 'ACTIVE_PLUG_CYCLE_CONFLICT',
        cpsId: key,
        activePlugEventId: active.plugEventId || null,
        activePlugCycleId: active.plugCycleId || null,
        activeProfileId: active.profileId || null,
      };
      throw error;
    }
    return {
      profile: active,
      activeProfile: active,
      governanceStatus: active.status,
      profiles: versions,
      history: versions,
      created: false,
      newPlugCycle: false,
      idempotent: Boolean(plugEventId && active.plugEventId === plugEventId),
    };
  }
  if (eventProfile) {
    const error = new Error('The Plug event already belongs to a closed governance cycle.');
    error.status = 409;
    error.details = {
      code: 'PLUG_EVENT_CYCLE_CLOSED',
      cpsId: key,
      plugEventId,
      plugCycleId: eventProfile.plugCycleId || null,
      profileId: eventProfile.profileId || null,
    };
    throw error;
  }

  const closedVersions = versions;
  const latest = [...closedVersions].reverse().find((profile) =>
    profile?.revisionType !== 'POLICY_REVISION' || profile?.status === GOVERNANCE_STATUS.APPROVED
  ) || getLatestProfile(closedVersions);
  {
      const profileVersion = closedVersions.length
        ? Math.max(...closedVersions.map((profile) => getProfileVersion(profile) + 1))
        : 1;
      const plugStartedAt = nowIso();
      const profile = {
        ...buildGovernanceProfile(key, cps, latest, {
          profileVersion,
          status: GOVERNANCE_STATUS.PENDING_APPROVAL,
          createdAt: plugStartedAt,
        }),
        previousProfileId: latest?.profileId || null,
        previousProfileVersion: latest?.profileVersion || null,
        plugCycleId: `${key}-plug-v${profileVersion}`,
        ...(plugEventId ? { plugEventId } : {}),
        plugCycleStatus: 'ACTIVE',
        plugStartedAt,
        plugClosedAt: null,
        approvedAt: null,
        approvedBy: null,
        rejectedAt: null,
        rejectedBy: null,
      };

      store.profileVersions[key] = sortProfilesByVersion([...closedVersions, profile]);
      store.profiles[key] = profile;
      const event = recordHistory(store, {
        eventType: latest ? 'GOVERNANCE_PLUG_CYCLE_OPENED' : 'GOVERNANCE_PROFILE_CREATED',
        cpsId: key,
        plugCycleId: profile.plugCycleId,
        profileId: profile.profileId,
        profileVersion: profile.profileVersion,
        previousProfileId: latest?.profileId || null,
        previousProfileVersion: latest?.profileVersion || null,
        status: profile.status,
        template: profile.template,
      });
      const hcmQueued = queueHcmGovernanceEvent(store, latest ? 'governance_plug_cycle_opened' : 'governance_profile_created', event);
      writeStore(store);
      const hcmPersistence = await deliverHcmGovernanceEvent(store, hcmQueued);
      return {
        profile,
        activeProfile: profile,
        governanceStatus: profile.status,
        profiles: store.profileVersions[key],
        history: store.profileVersions[key],
        created: true,
        newPlugCycle: Boolean(latest),
        hcmPersistence,
      };
  }
};

export const createGovernanceProfileRevision = (cpsId, expected = {}) => {
  const key = normalizeCpsKey(cpsId);
  if (!key) {
    const error = new Error('cpsId is required.');
    error.status = 400;
    throw error;
  }
  const store = readStore();
  const current = store.profiles[key] || null;
  assertExpectedActiveProfile(current, expected);
  if (normalizeGovernanceStatus(current.status) !== GOVERNANCE_STATUS.APPROVED) {
    const error = new Error('Only an approved active profile can create a policy revision.');
    error.status = 409;
    error.details = { code: 'GOVERNANCE_REVISION_REQUIRES_APPROVED_PROFILE', status: current.status };
    throw error;
  }
  const versions = sortProfilesByVersion(store.profileVersions[key] || []);
  const pending = versions.find((item) => item?.revisionType === 'POLICY_REVISION' &&
    item?.plugCycleId === current.plugCycleId && item?.status === GOVERNANCE_STATUS.PENDING_APPROVAL);
  if (pending) return { profile: clone(pending), activeProfile: clone(current), created: false, idempotent: true };

  const profileVersion = versions.length ? Math.max(...versions.map(getProfileVersion)) + 1 : getProfileVersion(current) + 1;
  const createdAt = nowIso();
  const profile = {
    ...buildGovernanceProfile(key, current, current, { profileVersion, status: GOVERNANCE_STATUS.PENDING_APPROVAL, createdAt }),
    profileId: buildGovernanceProfileId(key, profileVersion),
    previousProfileId: current.profileId,
    previousProfileVersion: current.profileVersion,
    plugEventId: current.plugEventId,
    plugCycleId: current.plugCycleId,
    plugCycleStatus: 'ACTIVE',
    plugStartedAt: current.plugStartedAt,
    plugClosedAt: null,
    approvedAt: null,
    approvedBy: null,
    rejectedAt: null,
    rejectedBy: null,
    revisionType: 'POLICY_REVISION',
  };
  store.profileVersions[key] = sortProfilesByVersion([...versions, profile]);
  // Keep the approved profile effective until a human approves this revision.
  recordHistory(store, {
    eventType: 'GOVERNANCE_POLICY_REVISION_CREATED', cpsId: key,
    profileId: profile.profileId, profileVersion, previousProfileId: current.profileId,
    previousProfileVersion: current.profileVersion, plugCycleId: current.plugCycleId,
    plugEventId: current.plugEventId, status: profile.status,
  });
  writeStore(store);
  return { profile: clone(profile), activeProfile: clone(current), created: true, idempotent: false };
};

const correlatedCloseIdentity = (input = {}) => {
  const identity = {
    cpsId: normalizeCpsKey(input.cpsId),
    profileId: String(input.profileId || '').trim(),
    plugCycleId: String(input.plugCycleId || '').trim(),
    plugEventId: String(input.plugEventId || '').trim(),
  };
  const missing = Object.entries(identity).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    const error = new Error(`Complete Plug cycle identity is required (${missing.join(', ')}).`);
    error.code = 'GOVERNANCE_UNPLUG_IDENTITY_REQUIRED';
    error.status = 400;
    error.details = { code: error.code, missing };
    throw error;
  }
  return identity;
};

const governanceCycleConflict = (code, message, identity, profile = null) => {
  const error = new Error(message);
  error.code = code;
  error.status = 409;
  error.details = { code, identity, activeProfileId: profile?.profileId || null,
    activePlugCycleId: profile?.plugCycleId || null, activePlugEventId: profile?.plugEventId || null };
  return error;
};

/** Read-only identity check used before the Unplug route queues any PPU event. */
export const validateGovernancePlugCycleForUnplug = (input = {}) => {
  const identity = correlatedCloseIdentity(input);
  const store = readStore();
  const versions = store.profileVersions[identity.cpsId] || [];
  const active = store.profiles[identity.cpsId]?.plugCycleStatus === 'ACTIVE'
    ? store.profiles[identity.cpsId]
    : versions.find((item) => item?.plugCycleStatus === 'ACTIVE') || null;
  const matches = (profile) => profile?.cpsId === identity.cpsId &&
    profile?.profileId === identity.profileId && profile?.plugCycleId === identity.plugCycleId &&
    profile?.plugEventId === identity.plugEventId;
  if (active && matches(active)) return { valid: true, idempotent: false, identity, profile: clone(active) };
  const closed = versions.find((item) => matches(item) && item?.plugCycleStatus === 'CLOSED' &&
    item?.unplugEventId === String(input.unplugEventId || '').trim());
  if (!active && closed) return { valid: true, idempotent: true, identity, profile: clone(closed) };
  throw governanceCycleConflict('GOVERNANCE_UNPLUG_IDENTITY_CONFLICT',
    'Unplug identity does not match the active Plug cycle.', identity, active);
};

/** Correlated, retry-safe close used only after the lifecycle authority accepts Unplug. */
export const closeGovernancePlugCycleCorrelated = (input = {}) => {
  const identity = correlatedCloseIdentity(input);
  const unplugEventId = String(input.unplugEventId || '').trim();
  const transitionId = String(input.unplugEvidence?.transitionId || '').trim();
  if (input.unplugEvidence?.accepted !== true || !unplugEventId || !transitionId) {
    const error = new Error('Accepted correlated Unplug evidence is required to close a Plug cycle.');
    error.code = 'GOVERNANCE_UNPLUG_EVIDENCE_REQUIRED';
    error.status = 409;
    error.details = { code: error.code };
    throw error;
  }
  const validation = validateGovernancePlugCycleForUnplug({ ...identity, unplugEventId });
  if (validation.idempotent) {
    if (validation.profile.unplugTransitionId !== transitionId) {
      throw governanceCycleConflict('GOVERNANCE_CLOSE_EVIDENCE_CONFLICT',
        'Retry evidence differs from the evidence used for the original close.', identity, validation.profile);
    }
    return { profile: validation.profile, governanceStatus: validation.profile.status, closed: false, idempotent: true };
  }

  const store = readStore();
  const current = store.profiles[identity.cpsId];
  if (!current || current.plugCycleStatus !== 'ACTIVE' || current.profileId !== identity.profileId ||
      current.plugCycleId !== identity.plugCycleId || current.plugEventId !== identity.plugEventId) {
    throw governanceCycleConflict('GOVERNANCE_UNPLUG_IDENTITY_CONFLICT',
      'Active Plug cycle changed before correlated close.', identity, current);
  }
  const plugClosedAt = nowIso();
  const profile = { ...current, plugCycleStatus: 'CLOSED', plugClosedAt,
    unplugEventId, unplugTransitionId: transitionId, closedBy: input.closedBy || 'lifecycle-unplug' };
  store.profiles[identity.cpsId] = profile;
  store.profileVersions[identity.cpsId] = sortProfilesByVersion(
    (store.profileVersions[identity.cpsId] || [current]).map((item) => item?.plugCycleId === identity.plugCycleId
      ? { ...item, plugCycleStatus: 'CLOSED', plugClosedAt, unplugEventId, unplugTransitionId: transitionId, closedBy: input.closedBy || 'lifecycle-unplug' }
      : item)
  );
  recordHistory(store, {
    eventType: 'GOVERNANCE_PLUG_CYCLE_CLOSED', ...identity,
    profileVersion: profile.profileVersion, status: profile.status,
    closedBy: profile.closedBy, unplugEventId, unplugTransitionId: transitionId, plugClosedAt,
  });
  writeStore(store);
  return { profile, governanceStatus: profile.status, closed: true, idempotent: false };
};

// Legacy compatibility for isolated historical tooling; the operational Unplug path uses
// closeGovernancePlugCycleCorrelated and must never close by CPS key alone.
export const closeGovernancePlugCycle = (cpsId, closedBy = 'lifecycle-unplug') => {
  const key = normalizeCpsKey(cpsId);
  if (!key) {
    const error = new Error('cpsId is required.');
    error.status = 400;
    throw error;
  }

  const store = readStore();
  const current = store.profiles[key] || null;
  if (!current || current.plugCycleStatus === 'CLOSED') {
    return {
      profile: current,
      governanceStatus: current?.status || GOVERNANCE_STATUS.NOT_DEFINED,
      closed: false,
    };
  }

  const plugClosedAt = nowIso();
  const profile = {
    ...current,
    plugCycleStatus: 'CLOSED',
    plugClosedAt,
  };
  store.profiles[key] = profile;
  store.profileVersions[key] = sortProfilesByVersion(
    (store.profileVersions[key] || [current]).map((item) => item?.plugCycleId === profile.plugCycleId
      ? { ...item, plugCycleStatus: 'CLOSED', plugClosedAt }
      : item)
  );
  const event = recordHistory(store, {
    eventType: 'GOVERNANCE_PLUG_CYCLE_CLOSED',
    cpsId: key,
    plugCycleId: profile.plugCycleId || null,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    status: profile.status,
    closedBy,
    plugClosedAt,
  });
  writeStore(store);
  return { profile, governanceStatus: profile.status, closed: true };
};

export const getGovernanceProfile = (cpsId) => {
  const key = normalizeCpsKey(cpsId);
  const store = readStore();
  const history = store.profileVersions[key] || [];
  const effective = store.profiles[key];
  const activeProfile = effective?.plugCycleStatus === 'ACTIVE'
    ? effective
    : history.filter((item) => item?.plugCycleStatus === 'ACTIVE' && item?.revisionType !== 'POLICY_REVISION').at(-1) || null;
  const pendingRevision = history.filter((item) => item?.revisionType === 'POLICY_REVISION' &&
    item?.status === GOVERNANCE_STATUS.PENDING_APPROVAL && item?.plugCycleId === activeProfile?.plugCycleId).at(-1) || null;
  return {
    ...buildGovernanceProfileResponse(activeProfile, history),
    activeProfile,
    profile: activeProfile,
    governanceStatus: activeProfile?.status || GOVERNANCE_STATUS.NOT_DEFINED,
    pendingRevision,
  };
};

export const getActiveGovernanceProfile = (cpsId) => {
  const key = normalizeCpsKey(cpsId);
  const store = readStore();
  const effective = store.profiles[key];
  if (effective?.plugCycleStatus === 'ACTIVE') return effective;
  return (store.profileVersions[key] || []).filter((profile) =>
    profile?.plugCycleStatus === 'ACTIVE' && profile?.revisionType !== 'POLICY_REVISION'
  ).at(-1) || null;
};

function resolveEditableProfile(store, key, expected) {
  const active = store.profiles[key] || null;
  if (!active) return { active, target: null, isRevision: false };
  const profileId = expected?.profileId;
  const target = !profileId || profileId === active.profileId
    ? active
    : (store.profileVersions[key] || []).find((item) => item?.profileId === profileId &&
      item?.revisionType === 'POLICY_REVISION' && item?.status === GOVERNANCE_STATUS.PENDING_APPROVAL) || null;
  const hasExpectedIdentity = Boolean(profileId || expected?.plugCycleId || expected?.plugEventId);
  if (!target || target.plugCycleStatus !== 'ACTIVE' || target.plugCycleId !== active.plugCycleId ||
      target.plugEventId !== active.plugEventId || (hasExpectedIdentity &&
        (profileId !== target.profileId || expected?.plugCycleId !== target.plugCycleId ||
          expected?.plugEventId !== target.plugEventId))) {
    assertExpectedActiveProfile(active, expected);
    const error = new Error('Governance revision does not belong to the current active Plug cycle.');
    error.status = 409;
    error.details = { code: 'GOVERNANCE_REVISION_CYCLE_MISMATCH', profileId: profileId || null };
    throw error;
  }
  if (target.profileId !== profileId) assertExpectedActiveProfile(target, expected);
  return { active, target, isRevision: target.revisionType === 'POLICY_REVISION' };
}

export const updateGovernanceProfile = (
  cpsId,
  policies = {},
  updatedBy = 'human-operator',
  expected = {}
) => {
  const key = normalizeCpsKey(cpsId);
  if (!key) {
    const error = new Error('cpsId is required.');
    error.status = 400;
    throw error;
  }

  const editablePolicies = normalizeEditableGovernancePolicies(policies);
  const store = readStore();
  const { active, target: current, isRevision } = resolveEditableProfile(store, key, expected);

  if (!current) {
    const error = new Error('Governance Profile not found.');
    error.status = 404;
    error.details = { code: 'GOVERNANCE_PROFILE_NOT_FOUND' };
    throw error;
  }

  if (normalizeGovernanceStatus(current.status) !== GOVERNANCE_STATUS.PENDING_APPROVAL) {
    const error = new Error('Governance Profile is not editable.');
    error.status = 409;
    error.details = {
      code: 'GOVERNANCE_PROFILE_NOT_EDITABLE',
      status: current.status,
    };
    throw error;
  }

  const existingActions = Array.isArray(current?.policies?.governableActions)
    ? current.policies.governableActions
    : [];
  const updatesByAction = new Map(editablePolicies.actions.map((item) => [item.action, item]));

  editablePolicies.actions.forEach((item) => {
    const exists = existingActions.some(
      (policy) => String(policy?.action || '').trim().toUpperCase() === item.action
    );
    if (!exists) {
      const error = new Error('Governance policy action is not present in this profile.');
      error.status = 400;
      error.details = { code: 'GOVERNANCE_POLICY_ACTION_NOT_FOUND', action: item.action };
      throw error;
    }
  });

  const previousPolicies = clone(current.policies);
  const updatedAt = nowIso();
  const profile = {
    ...current,
    updatedAt,
    updatedBy,
    policies: {
      ...(current.policies || {}),
      ...(editablePolicies.hasActions ? { governableActions: existingActions.map((policy) => {
        const action = String(policy?.action || '').trim().toUpperCase();
        const update = updatesByAction.get(action);
        if (!update) return policy;
        return {
          ...policy,
          autonomousLimit: update.autonomousLimit,
          humanApprovalLimit: update.humanApprovalLimit,
          decisions: buildLimitDecisions(update.autonomousLimit, update.humanApprovalLimit),
        };
      }) } : {}),
      ...(editablePolicies.hasRecommendation ? { recommendation: editablePolicies.recommendation } : {}),
    },
  };

  if (!isRevision) store.profiles[key] = profile;
  store.profileVersions[key] = sortProfilesByVersion(
    (store.profileVersions[key] || [current]).map((item) =>
      item?.profileId === profile.profileId
        ? profile
        : item
    )
  );

  recordHistory(store, {
    eventType: isRevision ? 'GOVERNANCE_POLICY_REVISION_UPDATED' : 'GOVERNANCE_PROFILE_UPDATED',
    cpsId: key,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    status: profile.status,
    updatedAt,
    updatedBy,
    previousPolicies,
    newPolicies: profile.policies,
  });

  writeStore(store);
  return { profile, activeProfile: store.profiles[key], governanceStatus: profile.status };
};

function assertExpectedActiveProfile(current, expected = {}) {
  const mismatches = ['profileId', 'plugCycleId', 'plugEventId'].filter(
    (field) => expected?.[field] != null && current?.[field] !== expected[field]
  );
  if (!current || current.plugCycleStatus !== 'ACTIVE' || mismatches.length) {
    const error = new Error('Governance decision does not match the active Plug cycle.');
    error.status = 409;
    error.details = {
      code: 'GOVERNANCE_CYCLE_MISMATCH',
      expected,
      activeProfileId: current?.profileId || null,
      activePlugCycleId: current?.plugCycleId || null,
      activePlugEventId: current?.plugEventId || null,
    };
    throw error;
  }
}

export const approveGovernanceProfile = async (cpsId, approvedBy = 'human-operator', expected = {}) => {
  const key = normalizeCpsKey(cpsId);
  const store = readStore();
  const effective = store.profiles[key] || null;
  if (!effective) {
    const error = new Error('Governance Profile not found. Complete Plug first.');
    error.status = 409;
    error.details = { code: 'GOVERNANCE_PROFILE_REQUIRED', cpsId: key };
    throw error;
  }
  const { active, target: current, isRevision } = resolveEditableProfile(store, key, expected);
  if (!active || active.plugCycleStatus !== 'ACTIVE') assertExpectedActiveProfile(active, expected);
  if (normalizeGovernanceStatus(current.status) !== GOVERNANCE_STATUS.PENDING_APPROVAL) {
    const error = new Error('Only the pending profile for the active Plug cycle can be approved.');
    error.status = 409;
    error.details = {
      code: 'GOVERNANCE_PROFILE_NOT_PENDING',
      cpsId: key,
      status: current.status,
      profileId: current.profileId,
    };
    throw error;
  }
  const profile = {
    ...approveGovernanceProfileSnapshot(current, approvedBy, nowIso()),
    profileId: current.profileId || buildGovernanceProfileId(key, current.profileVersion),
  };
  store.profiles[key] = profile;
  store.profileVersions[key] = sortProfilesByVersion(
    (store.profileVersions[key] || [current]).map((item) =>
      item?.profileId === profile.profileId
        ? profile
        : item
    )
  );
  const event = recordHistory(store, {
    eventType: isRevision ? 'GOVERNANCE_POLICY_REVISION_APPROVED' : 'GOVERNANCE_PROFILE_APPROVED',
    cpsId: key,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    status: profile.status,
    approvedBy,
  });
  const hcmQueued = queueHcmGovernanceEvent(store, 'governance_profile_approved', event);
  const ppuEvent = ['cpslai1', 'cpslai2', 'cpslai3'].includes(key)
    ? buildGovernanceDecisionPpuEvent({
        cpsId: key,
        decision: 'APPROVED',
        decidedBy: approvedBy,
        decisionEvent: event,
        profile,
      })
    : null;
  let ppuOutbox = null;
  if (ppuEvent) {
    try {
      ppuOutbox = enqueuePpuOutbox(store, ppuEvent);
    } catch (error) {
      const failure = sanitizeOutboxError(error);
      recordHistory(store, {
        eventType: 'PPU_OUTBOX_PREPARATION_FAILED', cpsId: key, ppuEventId: ppuEvent.eventId, error: failure,
      });
      ppuOutbox = { stored: false, error: failure };
    }
  }
  writeStore(store);
  const hcmPersistence = await deliverHcmGovernanceEvent(store, hcmQueued);
  return { profile, activeProfile: profile, governanceStatus: profile.status, ppuEvent, ppuOutbox, hcmPersistence };
};

export const rejectGovernanceProfile = async (cpsId, rejectedBy = 'human-operator', expected = {}) => {
  const key = normalizeCpsKey(cpsId);
  const store = readStore();
  const effective = store.profiles[key] || null;
  if (!effective) {
    const error = new Error('Governance Profile not found. Complete Plug first.');
    error.status = 409;
    error.details = { code: 'GOVERNANCE_PROFILE_REQUIRED', cpsId: key };
    throw error;
  }
  const { active, target: current, isRevision } = resolveEditableProfile(store, key, expected);
  if (!active || active.plugCycleStatus !== 'ACTIVE') assertExpectedActiveProfile(active, expected);
  if (normalizeGovernanceStatus(current.status) !== GOVERNANCE_STATUS.PENDING_APPROVAL) {
    const error = new Error('Only the pending profile for the active Plug cycle can be rejected.');
    error.status = 409;
    error.details = {
      code: 'GOVERNANCE_PROFILE_NOT_PENDING',
      cpsId: key,
      status: current.status,
      profileId: current.profileId,
    };
    throw error;
  }
  const decisionEffective = normalizeGovernanceStatus(current.status) !== GOVERNANCE_STATUS.DENIED;
  const profile = {
    ...current,
    status: GOVERNANCE_STATUS.DENIED,
    rejectedAt: nowIso(),
    rejectedBy,
  };
  if (!isRevision) store.profiles[key] = profile;
  store.profileVersions[key] = sortProfilesByVersion(
    (store.profileVersions[key] || [current]).map((item) =>
      item?.profileId === profile.profileId
        ? profile
        : item
    )
  );
  const event = recordHistory(store, {
    eventType: isRevision ? 'GOVERNANCE_POLICY_REVISION_REJECTED' : 'GOVERNANCE_PROFILE_REJECTED',
    cpsId: key,
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    status: profile.status,
    rejectedBy,
  });
  const hcmQueued = queueHcmGovernanceEvent(store, 'governance_profile_rejected', event);
  const ppuEvent = ['cpslai1', 'cpslai2', 'cpslai3'].includes(key) && decisionEffective
    ? buildGovernanceDecisionPpuEvent({
        cpsId: key,
        decision: 'REJECTED',
        decidedBy: rejectedBy,
        decisionEvent: event,
        profile,
      })
    : null;
  let ppuOutbox = null;
  if (ppuEvent) {
    try {
      ppuOutbox = enqueuePpuOutbox(store, ppuEvent);
    } catch (error) {
      const failure = sanitizeOutboxError(error);
      recordHistory(store, {
        eventType: 'PPU_OUTBOX_PREPARATION_FAILED', cpsId: key, ppuEventId: ppuEvent.eventId, error: failure,
      });
      ppuOutbox = { stored: false, error: failure };
    }
  }
  writeStore(store);
  const hcmPersistence = await deliverHcmGovernanceEvent(store, hcmQueued);
  return { profile, activeProfile: store.profiles[key], governanceStatus: profile.status, ppuEvent, ppuOutbox, hcmPersistence };
};

export const checkGovernance = async (request = {}) => {
  const cpsId = normalizeCpsKey(request.cpsId);
  const store = readStore();
  const profile = store.profiles[cpsId] || buildGovernanceProfile(cpsId);
  const status = normalizeGovernanceStatus(profile.status);
  let result;

  if (status !== GOVERNANCE_STATUS.APPROVED) {
    result = {
      decision: GOVERNANCE_DECISION.DENY,
      policy: 'governanceStatus',
      limit: null,
      requested: Number.isFinite(Number(request.variation)) ? Number(request.variation) : null,
      reason: 'GOVERNANCE_NOT_APPROVED',
    };
  } else {
    result = evaluateGovernancePolicy({
      profile,
      action: request.action,
      variation: request.variation,
    });
  }

  const actionPolicy = getGovernableActionPolicy(profile, request.action);
  let pendingAction = null;
  if (result.decision === GOVERNANCE_DECISION.HUMAN_APPROVAL) {
    const actionId = `GA-${String((Object.keys(store.pendingActions || {}).length + 1)).padStart(3, '0')}`;
    pendingAction = {
      actionId,
      cpsId,
      action: String(request.action || '').trim().toUpperCase(),
      requestedValue: Number.isFinite(Number(request.requestedValue))
        ? Number(request.requestedValue)
        : result.requested,
      variation: result.requested,
      unit: request.unit || '%',
      source: request.source || 'recommendation',
      recommendation: request.recommendation || null,
      episodeId: request.episodeId || null,
      correlationId: request.correlationId || request.episodeId || null,
      governanceDecision: result.decision,
      policy: result.policy,
      autonomousLimit: actionPolicy?.autonomousLimit ?? result.limit,
      status: GOVERNANCE_ACTION_STATUS.PENDING_HUMAN_APPROVAL,
      executionStatus: 'NOT_EXECUTED',
      executionResult: null,
      createdAt: nowIso(),
      approvedAt: null,
      rejectedAt: null,
    };
    store.pendingActions[actionId] = pendingAction;
  }

  const event = recordHistory(store, {
    eventType: 'GOVERNANCE_CHECK',
    cpsId,
    action: String(request.action || '').trim().toUpperCase(),
    requested: result.requested,
    unit: request.unit || '%',
    policy: result.policy,
    governanceResult: result.decision,
    pendingActionId: pendingAction?.actionId || null,
    episodeId: request.episodeId || null,
    recommendation: request.recommendation || null,
  });
  const hcmResults = [];
  const checkHcmQueued = queueHcmGovernanceEvent(store, 'governance_check', event);
  writeStore(store); // The governance decision is durable before any HCM attempt or action execution.
  hcmResults.push(await deliverHcmGovernanceEvent(store, checkHcmQueued));

  let execution = null;
  if (result.decision === GOVERNANCE_DECISION.ALLOW) {
    const actionRequest = {
      cpsId,
      action: String(request.action || '').trim().toUpperCase(),
      requestedValue: Number.isFinite(Number(request.requestedValue))
        ? Number(request.requestedValue)
        : result.requested,
      variation: result.requested,
      unit: request.unit || '%',
      source: request.source || 'recommendation',
      recommendation: request.recommendation || null,
      episodeId: request.episodeId || null,
      governanceDecision: result.decision,
    };
    try {
      execution = await executeGovernedAction(actionRequest);
      const recorded = recordGovernedActionExecution(store, actionRequest, execution, result.decision);
      writeStore(store);
      hcmResults.push(await deliverHcmGovernanceEvent(store, recorded.hcmQueued));
    } catch (error) {
      execution = {
        executionStatus: 'FAILED',
        executedAt: nowIso(),
        error: error?.message || String(error),
        details: error?.details || null,
      };
      recordHistory(store, {
        eventType: 'GOVERNED_ACTION_EXECUTION_FAILED',
        cpsId,
        action: actionRequest.action,
        requested: actionRequest.requestedValue,
        unit: actionRequest.unit,
        governanceDecision: result.decision,
        episodeId: request.episodeId || null,
        executionStatus: execution.executionStatus,
        error: execution.error,
      });
      const hcmQueued = queueHcmGovernanceEvent(store, 'governed_action_executed', {
        ...actionRequest,
        eventType: 'GOVERNED_ACTION_EXECUTION_FAILED',
        executionStatus: execution.executionStatus,
        error: execution.error,
        episodeId: request.episodeId || null,
      });
      writeStore(store);
      hcmResults.push(await deliverHcmGovernanceEvent(store, hcmQueued));
    }
  }

  writeStore(store);

  return {
    ...result,
    profile,
    governanceStatus: profile.status,
    pendingAction,
    execution,
    hcmPersistence: hcmResults,
  };
};

export const listPendingGovernanceActions = () =>
  Object.values(readStore().pendingActions || {}).sort(
    (a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );

export const decideGovernanceAction = async (actionId, decision, decidedBy = 'human-operator') => {
  const store = readStore();
  const action = store.pendingActions[actionId];
  if (!action) {
    const error = new Error('Pending governance action not found.');
    error.status = 404;
    throw error;
  }

  // Once a human decision is committed, retries only reconcile pending HCM
  // audit records. They never execute the governed action a second time.
  if (action.status !== GOVERNANCE_ACTION_STATUS.PENDING_HUMAN_APPROVAL) {
    const hcmPersistence = await flushPendingGovernanceHcmEvents();
    return { action, pendingActions: listPendingGovernanceActions(), hcmPersistence, idempotent: true };
  }

  const approved = decision === GOVERNANCE_ACTION_STATUS.APPROVED;
  const next = {
    ...action,
    status: approved ? GOVERNANCE_ACTION_STATUS.APPROVED : GOVERNANCE_ACTION_STATUS.REJECTED,
    decidedBy,
    decidedAt: nowIso(),
    approvedAt: approved ? nowIso() : action.approvedAt,
    rejectedAt: approved ? action.rejectedAt : nowIso(),
    executionStatus: approved ? 'PENDING_EXECUTION' : 'NOT_EXECUTED',
  };
  store.pendingActions[actionId] = next;

  const event = recordHistory(store, {
    eventType: 'GOVERNANCE_HUMAN_DECISION',
    actionId,
    cpsId: next.cpsId,
    action: next.action,
    decision: approved ? 'APPROVED' : 'REJECTED',
    decidedBy,
    episodeId: next.episodeId || null,
  });
  const hcmResults = [];
  const decisionHcmQueued = queueHcmGovernanceEvent(store, 'governance_human_decision', event);
  // Commit the human decision before HCM I/O or the governed action.
  writeStore(store);
  hcmResults.push(await deliverHcmGovernanceEvent(store, decisionHcmQueued));

  if (approved) {
    try {
      const execution = await executeGovernedAction({
        ...next,
        governanceActionId: actionId,
        governanceDecision: GOVERNANCE_DECISION.HUMAN_APPROVAL,
      });
      store.pendingActions[actionId] = {
        ...next,
        executionStatus: 'EXECUTED',
        executedAt: execution.executedAt,
        executionResult: execution,
      };
      const recorded = recordGovernedActionExecution(store, store.pendingActions[actionId], execution, GOVERNANCE_DECISION.HUMAN_APPROVAL);
      writeStore(store);
      hcmResults.push(await deliverHcmGovernanceEvent(store, recorded.hcmQueued));
    } catch (error) {
      store.pendingActions[actionId] = {
        ...next,
        executionStatus: 'FAILED',
        executionError: error?.message || String(error),
        executionFailedAt: nowIso(),
      };
      recordHistory(store, {
        eventType: 'GOVERNED_ACTION_EXECUTION_FAILED',
        actionId,
        cpsId: next.cpsId,
        action: next.action,
        governanceDecision: GOVERNANCE_DECISION.HUMAN_APPROVAL,
        episodeId: next.episodeId || null,
        executionStatus: 'FAILED',
        error: error?.message || String(error),
      });
      const hcmQueued = queueHcmGovernanceEvent(store, 'governed_action_executed', {
        ...store.pendingActions[actionId],
        eventType: 'GOVERNED_ACTION_EXECUTION_FAILED',
        executionStatus: 'FAILED',
        error: error?.message || String(error),
      });
      writeStore(store);
      hcmResults.push(await deliverHcmGovernanceEvent(store, hcmQueued));
    }
  }

  writeStore(store);
  return { action: store.pendingActions[actionId], pendingActions: listPendingGovernanceActions(), hcmPersistence: hcmResults };
};

export const governanceStoreService = {
  ensureGovernanceProfile,
  createGovernanceProfileForPlug,
  closeGovernancePlugCycle,
  closeGovernancePlugCycleCorrelated,
  validateGovernancePlugCycleForUnplug,
  getGovernanceProfile,
  updateGovernanceProfile,
  approveGovernanceProfile,
  rejectGovernanceProfile,
  checkGovernance,
  listPendingGovernanceActions,
  decideGovernanceAction,
  flushPendingGovernanceHcmEvents,
  enqueuePpuOutboxEvent,
  listPpuOutboxEvents,
  markPpuOutboxEventPublished,
  markPpuOutboxEventFailed,
};
