'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCPSContext } from '../context/CPSContext';
import { sanitizeTextEncoding } from '../lib/text/sanitizeTextEncoding';
import { formatCpsCardTitle } from '../lib/acsm/cpsCardTitle.mjs';
import CpsFunctionalityPanel from './CpsFunctionalityPanel';
import GovernanceConfiguration from './GovernanceConfiguration';
import { governancePermitsPlay } from '../lib/governance/uiState.mjs';

const PLUG_SERVICE_MAPPING = [
  ['REGISTERED CPS', 'summary.registeredCPS'],
  ['OPERATIONALLY LINKED', 'summary.operationallyLinked'],
  ['IDENTIFICATION', 'assets[].identification'],
  ['AAS METADATA', 'assets[].aas'],
  ['SEMANTIC IDENTIFICATION', 'assets[].semanticIdentification'],
  ['DISCOVERED CAPABILITIES', 'assets[].capabilities'],
  ['INTEGRATION INTERFACES', 'assets[].interfaces'],
  ['SUPPORTED PHASES', 'assets[].supportedPhases'],
  ['LIFECYCLE EVIDENCE', 'assets[].lifecycleEvidence'],
];

const txt = (value, fallback = '-') => sanitizeTextEncoding(value, { fallback });
const semanticCategoryLabel = (value) => txt(value).replaceAll('_', ' ');

const formatEventDate = (ts) => {
  if (!ts) return 'Timestamp unavailable';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return 'Invalid date';
  }
};

const getLifecycleBadgeLabel = ({ inPlay, maintenanceInProgress, lifecyclePhase, hasActivePlugCycle }) => {
  if (lifecyclePhase === 'unplug' && hasActivePlugCycle) return 'Unplug';
  if (lifecyclePhase === 'plug') return 'Plug';
  if (lifecyclePhase === 'play') return 'Play';
  if (maintenanceInProgress) return 'Maintenance';
  if (inPlay) return 'Operational';
  return 'Ready';
};

const getLifecycleBadgeClass = ({ inPlay, maintenanceInProgress }) => {
  if (maintenanceInProgress) return 'plug-asset-state-maintenance';
  if (inPlay) return 'plug-asset-state-operational';
  return 'plug-asset-state-ready';
};

const normalizeSupportedPhaseLabel = (value) =>
  txt(value, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();

const normalizeSupportedPhases = (value) => {
  if (Array.isArray(value)) return value.map(normalizeSupportedPhaseLabel).filter(Boolean);
  return String(value || '')
    .split(/[|,;/]+/)
    .map(normalizeSupportedPhaseLabel)
    .filter(Boolean);
};

const normalizeCpsKey = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(cps)0+/, '$1');

const getEvidenceForCps = (events = [], cps) => {
  const cpsKeys = new Set(
    [cps?.id, cps?.nome, cps?.topic, cps?.lifecycle?.cpsId, cps?.lifecycle?.baseTopic]
      .map(normalizeCpsKey)
      .filter(Boolean)
  );

  const cpsEvents = events.filter((event) =>
    [event?.cpsId, event?.cpsName, event?.topic, event?.details?.cpsId, event?.details?.lifecycleBaseTopic]
      .map(normalizeCpsKey)
      .some((key) => cpsKeys.has(key))
  );

  const maintenanceEvents = cpsEvents.filter((event) => {
    const type = String(event?.eventType || event?.type || '').toLowerCase();
    return type === 'maintenance_entered' || type === 'maintenance_started';
  });
  return {
    maintenanceCount: maintenanceEvents.length,
    events: cpsEvents,
  };
};

export default function PlugFase() {
  const {
    acsmConfig,
    availableCPSNames = [],
    availableCPS = [],
    registerCPS,
    plugCPS,
    addedCPS,
    playPhaseCPS,
    unplugCPS,
    governanceProfiles = {},
    refreshGovernanceProfile,
    createGovernanceProfileRevision,
    updateGovernanceProfile,
    approveGovernanceProfile,
    rejectGovernanceProfile,
    requestLifecyclePlayGate,
    addCPS,
  } =
    useCPSContext();

  const fileInputRef = useRef(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isDownloadingLog, setIsDownloadingLog] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [unpluggingCpsId, setUnpluggingCpsId] = useState(null);
  const [pluggingCpsId, setPluggingCpsId] = useState(null);
  const [plugLifecycleEvents, setPlugLifecycleEvents] = useState([]);
  const [plugApiModalOpen, setPlugApiModalOpen] = useState(false);
  const [plugApiInspection, setPlugApiInspection] = useState({
    state: 'idle', data: null, httpStatus: null, error: null,
  });
  const [plugApiCopyFeedback, setPlugApiCopyFeedback] = useState('');
  const [plugProjectedAssets, setPlugProjectedAssets] = useState([]);
  const [functionalityModalCps, setFunctionalityModalCps] = useState(null);
  const [governanceModal, setGovernanceModal] = useState(null);
  const [governancePanelLoading, setGovernancePanelLoading] = useState(false);
  const [governancePanelError, setGovernancePanelError] = useState('');
  const [playAuthorizations, setPlayAuthorizations] = useState({});

  const eligiblePlayCPS = Array.isArray(playPhaseCPS) ? playPhaseCPS : addedCPS;
  const cpsByName = useMemo(() => {
    const map = {};
    (availableCPS || []).forEach((cps) => {
      if (cps?.nome) map[cps.nome] = cps;
    });
    return map;
  }, [availableCPS]);
  const plugApiAssets = useMemo(
    () => (availableCPS || []).map((cps) => {
      const lifecycleEvidence = getEvidenceForCps(plugLifecycleEvents, cps);

      return {
        cps: {
          cpsId: cps?.id || null,
          displayName: cps?.displayName || cps?.nome || null,
          lifecyclePhase: cps?.lifecyclePhase || cps?.lifecycle?.currentPhase || null,
          status: cps?.status || null,
          operationalState: cps?.operationalState || null,
          playAuthorization: cps?.playAuthorization || null,
        },
        identification: {
          manufacturer: cps?.manufacturer || null,
          assetType: cps?.assetType || null,
          serialNumber: cps?.serialNumber || null,
          description: cps?.descricao || null,
        },
        aas: cps?.aasMetadata || null,
        interfaces: {
          baseTopic: cps?.topic || null,
          brokerHost: cps?.server || null,
          brokerPort: cps?.brokerPort || null,
          brokerWebSocket: cps?.brokerWs || null,
          endpoints: cps?.endpoints || null,
        },
        supportedPhases: normalizeSupportedPhases(cps?.lifecycle?.supportedPhases),
        lifecycleEvidence: {
          maintenanceCount: lifecycleEvidence.maintenanceCount,
          events: lifecycleEvidence.events,
        },
      };
    }),
    [availableCPS, plugLifecycleEvents]
  );

  const latestPlugSnapshotRef = useRef(null);

  useEffect(() => {
    latestPlugSnapshotRef.current = {
      acsmId: acsmConfig?.id || 'acsm1',
      operationallyLinked: eligiblePlayCPS.length,
      assets: plugApiAssets,
    };
  }, [
    acsmConfig?.id,
    eligiblePlayCPS.length,
    plugApiAssets,
  ]);

  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    let lastSuccessfulSnapshot = null;
    const controller = new AbortController();

    const synchronizePlug = async () => {
      if (disposed || inFlight) return;

      const snapshot = latestPlugSnapshotRef.current;
      if (!snapshot) return;

      const signature = JSON.stringify(snapshot);
      if (signature === lastSuccessfulSnapshot) return;

      inFlight = true;

      try {
        const response = await fetch('/api/acsm/plug', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
          body: JSON.stringify({
            ...snapshot,
            timestamp: new Date().toISOString(),
          }),
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(data?.error || `HTTP ${response.status}`);
        }

        const semanticResponse = await fetch('/api/acsm/plug', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });

        const semanticState = await semanticResponse.json().catch(() => null);

        if (!semanticResponse.ok) {
          throw new Error(`HTTP ${semanticResponse.status}`);
        }

        if (!disposed) {
          setPlugProjectedAssets(
            Array.isArray(semanticState?.assets)
              ? semanticState.assets
              : Array.isArray(data?.assets)
                ? data.assets
                : []
          );

          lastSuccessfulSnapshot = signature;
        }
      } catch (error) {
        if (!disposed && error?.name !== 'AbortError') {
          console.warn(
            '[ACSM PLUG] API synchronization failed:',
            error?.message || error
          );
        }
      } finally {
        inFlight = false;
      }
    };

    synchronizePlug();

    const timerId = window.setInterval(synchronizePlug, 5000);

    return () => {
      disposed = true;
      window.clearInterval(timerId);
      controller.abort();
    };
  }, [acsmConfig?.id]);

  const loadPlugApiInspection = async () => {
    setPlugApiInspection((current) => ({ ...current, state: 'loading', error: null }));
    setPlugApiCopyFeedback('');
    try {
      const response = await fetch('/api/acsm/plug', { method: 'GET', cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw Object.assign(new Error(data?.error || `HTTP ${response.status}`), { httpStatus: response.status });
      }
      setPlugApiInspection({ state: 'success', data, httpStatus: response.status, error: null });
    } catch (error) {
      setPlugApiInspection({
        state: 'error', data: null, httpStatus: error?.httpStatus ?? null,
        error: error?.message || 'Unknown error',
      });
    }
  };

  const openPlugApiModal = () => {
    setPlugApiModalOpen(true);
    loadPlugApiInspection();
  };

  const closePlugApiModal = () => {
    setPlugApiModalOpen(false);
    setPlugApiCopyFeedback('');
  };

  const copyPlugApiJson = async () => {
    if (!plugApiInspection.data || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(plugApiInspection.data, null, 2));
      setPlugApiCopyFeedback('Copied');
    } catch {
      setPlugApiCopyFeedback('Copy failed');
    }
  };

  const loadLifecycleEvents = useCallback(async () => {
    try {
      const response = await fetch('/api/plug-log', { method: 'GET', cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        setPlugLifecycleEvents(Array.isArray(data?.events) ? data.events : []);
      }
    } catch {
      setPlugLifecycleEvents([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;

    const refreshLifecycleEvents = () => {
      if (!cancelled) loadLifecycleEvents();
    };

    refreshLifecycleEvents();
    window.addEventListener('plug-lifecycle-evidence-updated', refreshLifecycleEvents);
    timerId = window.setInterval(refreshLifecycleEvents, 30000);

    return () => {
      cancelled = true;
      window.removeEventListener('plug-lifecycle-evidence-updated', refreshLifecycleEvents);
      if (timerId) window.clearInterval(timerId);
    };
  }, [loadLifecycleEvents]);

  const handlePickFile = () => fileInputRef.current?.click();

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatusMsg('');
    setErrorMsg('');

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        const ok = await registerCPS(parsed);
        if (ok) setStatusMsg('CPS AAS registered. Execute Plug on its card to open a governance cycle.');
        else setErrorMsg('Failed to register CPS AAS. Check the lifecycle log.');
      } catch {
        setErrorMsg('Invalid JSON or incompatible CPS AAS. Verify assetAdministrationShells, submodels and AssetInterfacesDescription.');
      } finally {
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setErrorMsg('Could not read the selected file.');
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const downloadFile = async (endpoint, fallbackName, successMessage, errorBase, setLoading) => {
    try {
      setLoading(true);
      setStatusMsg('');
      setErrorMsg('');

      const response = await fetch(endpoint, { method: 'GET', cache: 'no-store' });
      if (!response.ok) {
        let message = errorBase;
        try {
          const err = await response.json();
          message = err?.error || err?.details || message;
        } catch {
          // ignore
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition');
      let fileName = fallbackName;
      if (disposition) {
        const match = disposition.match(/filename="([^"]+)"/);
        if (match?.[1]) fileName = match[1];
      }

      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      setStatusMsg(successMessage);
    } catch (error) {
      console.error(errorBase, error);
      setErrorMsg(error.message || errorBase);
    } finally {
      setLoading(false);
    }
  };

  const handlePlug = async (cps) => {
    if (!cps?.id || pluggingCpsId) return;
    setPluggingCpsId(cps.id);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const result = await plugCPS?.(cps.id);
      if (!result?.ok) {
        throw new Error(result?.reason || 'Plug did not complete.');
      }
      setPlugProjectedAssets(Array.isArray(result.state?.assets) ? result.state.assets : []);
      setPlayAuthorizations((current) => ({
        ...current,
        [normalizeCpsKey(cps.id)]: {
          ok: false,
          reason: 'GOVERNANCE_APPROVAL_REQUIRED',
          profileId: result.activeProfile?.profileId || null,
          plugCycleId: result.activeProfile?.plugCycleId || null,
          plugEventId: result.activeProfile?.plugEventId || null,
        },
      }));
      await handleReviewGovernance(
        { ...cps, lifecyclePhase: 'plug', governanceProfile: result.activeProfile },
        result.activeProfile
      );
      setStatusMsg(
        `${cps.displayName || cps.nome}: Plug completed with a pending Governance Profile. Human approval is required before Play.`
      );
    } catch (error) {
      setErrorMsg(error?.message || 'Unable to execute Plug for this CPS.');
    } finally {
      setPluggingCpsId(null);
    }
  };

  const hasCompleteGovernanceIdentity = (profile, cpsId) => Boolean(
    profile?.profileId && profile?.plugCycleId && profile?.plugEventId &&
    profile?.plugCycleStatus === 'ACTIVE' &&
    normalizeCpsKey(profile?.cpsId) === normalizeCpsKey(cpsId)
  );

  const sameGovernanceIdentity = (left, right) => Boolean(
    left && right && left.profileId === right.profileId &&
    left.plugCycleId === right.plugCycleId && left.plugEventId === right.plugEventId &&
    normalizeCpsKey(left.cpsId) === normalizeCpsKey(right.cpsId)
  );

  const handleReviewGovernance = async (cps, expectedProfile = null) => {
    const cpsId = cps?.id || cps?.cpsId;
    const expected = expectedProfile || governanceProfiles[normalizeCpsKey(cpsId)] || cps?.governanceProfile || null;
    setGovernanceModal({ cps: { ...cps, id: cpsId, governanceProfile: expected }, expectedProfile: expected });
    setGovernancePanelError('');
    if (!cpsId || !hasCompleteGovernanceIdentity(expected, cpsId)) {
      setGovernancePanelError('Cannot open Governance Profile: the active Plug identity is missing or incomplete.');
      return;
    }
    setGovernancePanelLoading(true);
    try {
      const loaded = await refreshGovernanceProfile?.(cpsId, expected);
      if (!sameGovernanceIdentity(loaded, expected)) {
        throw new Error('Governance Profile identity does not match the active Plug cycle.');
      }
      const reviewProfile = loaded.pendingRevision || loaded;
      setGovernanceModal({ cps: { ...cps, id: cpsId, governanceProfile: loaded }, expectedProfile: reviewProfile });
    } catch (error) {
      setGovernancePanelError(error?.message || `Unable to load Governance Profile for ${cpsId}.`);
    } finally {
      setGovernancePanelLoading(false);
    }
  };

  const updateOpenGovernanceProfile = (profile) => {
    setGovernanceModal((current) => {
      if (!current) return current;
      const existing = current.cps?.governanceProfile;
      if (profile?.revisionType === 'POLICY_REVISION') {
        if (profile.status === 'PENDING_APPROVAL') {
          return {
            cps: { ...current.cps, governanceProfile: { ...existing, pendingRevision: profile } },
            expectedProfile: profile,
          };
        }
        if (profile.status === 'DENIED') {
          const effective = { ...(existing || {}) };
          delete effective.pendingRevision;
          return { cps: { ...current.cps, governanceProfile: effective }, expectedProfile: effective };
        }
      }
      return { cps: { ...current.cps, governanceProfile: profile }, expectedProfile: profile };
    });
  };

  const handleCreateGovernanceRevision = async (cpsId, expectedProfile) => {
    setGovernancePanelLoading(true);
    setGovernancePanelError('');
    try {
      const revision = await createGovernanceProfileRevision?.(cpsId, expectedProfile);
      if (!sameGovernanceIdentity(revision, expectedProfile) || revision?.status !== 'PENDING_APPROVAL') {
        throw new Error('Created policy revision does not match the active Plug cycle.');
      }
      updateOpenGovernanceProfile(revision);
      return revision;
    } catch (error) {
      setGovernancePanelError(error?.message || 'Unable to create Governance Policy Revision.');
      throw error;
    } finally {
      setGovernancePanelLoading(false);
    }
  };

  const handleSaveGovernance = async (cpsId, policies, expectedProfile) => {
    setGovernancePanelLoading(true);
    setGovernancePanelError('');
    try {
      const profile = await updateGovernanceProfile?.(cpsId, policies, expectedProfile);
      if (!sameGovernanceIdentity(profile, expectedProfile) || profile?.status !== 'PENDING_APPROVAL') {
        throw new Error('Saved Governance Profile does not match the pending Plug cycle.');
      }
      updateOpenGovernanceProfile(profile);
      if (profile?.revisionType !== 'POLICY_REVISION') {
        setPlayAuthorizations((current) => ({
          ...current,
          [normalizeCpsKey(cpsId)]: { ok: false, reason: 'GOVERNANCE_APPROVAL_REQUIRED' },
        }));
      }
      return profile;
    } catch (error) {
      setGovernancePanelError(error?.message || 'Unable to save Governance Profile changes.');
      throw error;
    } finally {
      setGovernancePanelLoading(false);
    }
  };

  const handleApproveGovernance = async (cpsId, expectedProfile) => {
    setGovernancePanelLoading(true);
    setGovernancePanelError('');
    try {
      const profile = await approveGovernanceProfile?.(cpsId, expectedProfile);
      if (!sameGovernanceIdentity(profile, expectedProfile) || profile?.status !== 'APPROVED') {
        throw new Error('Approved Governance Profile does not match the active Plug cycle.');
      }
      updateOpenGovernanceProfile(profile);
      const gate = await requestLifecyclePlayGate?.({ id: cpsId, governanceProfile: profile }, profile);
      setPlayAuthorizations((current) => ({ ...current, [normalizeCpsKey(cpsId)]: gate || null }));
    } catch (error) {
      setGovernancePanelError(error?.message || 'Unable to approve Governance Profile.');
    } finally {
      setGovernancePanelLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const candidates = (plugProjectedAssets || []).map((asset) => ({
      cpsId: asset?.cps?.cpsId || asset?.cps?.id,
      lifecyclePhase: asset?.cps?.lifecyclePhase || asset?.cps?.lifecycle?.currentPhase,
      profile: asset?.governance?.activeProfile || null,
      consistency: asset?.governance?.consistency,
    })).filter((item) =>
      item.lifecyclePhase === 'plug' && item.consistency === 'CONSISTENT' &&
      hasCompleteGovernanceIdentity(item.profile, item.cpsId)
    );
    Promise.all(candidates.map(async ({ cpsId, profile }) => [
      normalizeCpsKey(cpsId),
      await requestLifecyclePlayGate?.({ id: cpsId, governanceProfile: profile }, profile),
    ])).then((entries) => {
      if (!cancelled) setPlayAuthorizations(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [plugProjectedAssets, requestLifecyclePlayGate]);

  const handleRejectGovernance = async (cpsId, expectedProfile) => {
    setGovernancePanelLoading(true);
    setGovernancePanelError('');
    try {
      const profile = await rejectGovernanceProfile?.(cpsId, expectedProfile);
      if (!sameGovernanceIdentity(profile, expectedProfile) || profile?.status !== 'DENIED') {
        throw new Error('Denied Governance Profile does not match the active Plug cycle.');
      }
      updateOpenGovernanceProfile(profile);
      if (profile?.revisionType !== 'POLICY_REVISION') {
        setPlayAuthorizations((current) => ({
          ...current,
          [normalizeCpsKey(cpsId)]: { ok: false, reason: 'GOVERNANCE_APPROVAL_REQUIRED' },
        }));
      }
    } catch (error) {
      setGovernancePanelError(error?.message || 'Unable to reject Governance Profile.');
    } finally {
      setGovernancePanelLoading(false);
    }
  };

  const handlePlay = async (cps) => {
    if (!cps?.id) return;
    setErrorMsg('');
    const ok = await addCPS?.(cps.id);
    if (!ok) setErrorMsg(`${cps.nome || cps.id}: Play was not authorized by the backend lifecycle gate.`);
  };

  const handleUnplug = async (cps, expectedProfile = null) => {
    setErrorMsg('');
    setStatusMsg('');
    setUnpluggingCpsId(cps?.id || null);
    try {
      const ok = await unplugCPS(cps?.id || cps?.cpsId, expectedProfile);
      if (!ok) throw new Error('ACSM did not complete the Unplug transition.');
      setPlayAuthorizations((current) => {
        const next = { ...current };
        delete next[normalizeCpsKey(cps?.id || cps?.cpsId)];
        return next;
      });
      const response = await fetch('/api/acsm/plug', { method: 'GET', cache: 'no-store' });
      const state = await response.json().catch(() => null);
      if (response.ok) setPlugProjectedAssets(Array.isArray(state?.assets) ? state.assets : []);
      setStatusMsg(`${cps?.nome || cps?.id} was unplugged in the ACSM.`);
    } catch (error) {
      setErrorMsg(`Unable to unplug ${cps?.nome || cps?.id}: ${error?.message || error}`);
    } finally {
      setUnpluggingCpsId(null);
    }
  };

  const handleCloseDeniedPlugCycle = async (cps, profile) => {
    if (String(profile?.status || '').toUpperCase() !== 'DENIED' ||
        !hasCompleteGovernanceIdentity(profile, cps?.id)) {
      setErrorMsg('Plug cycle closure is available only for the active denied cycle with complete governance identity.');
      return;
    }
    const confirmed = window.confirm(
      `Close the denied Plug cycle for ${cps?.nome || cps?.id}? The DENIED decision will be preserved in history. A future Plug will create a new PENDING_APPROVAL profile.`
    );
    if (!confirmed) return;
    await handleUnplug(cps, profile);
  };

  return (
    <div className="component-container plug-fase plug-asset-phase">
      <div className="plug-phase-summary">
        <div className="plug-asset-header plug-asset-header-top">
          <div className="plug-asset-header-main">
            <h2>Plug Phase</h2>
            <p className="plug-asset-subtitle">
              Asset registration, onboarding and lifecycle evidence for cyber-physical systems.
            </p>
          </div>

          <div className="plug-asset-summary plug-asset-summary-extended">
            <div className="plug-asset-summary-card">
              <span className="plug-asset-summary-label">Registered CPS</span>
              <strong className="plug-asset-summary-value">
                {availableCPSNames.length}
              </strong>
            </div>
            <div className="plug-asset-summary-card">
              <span className="plug-asset-summary-label">Operationally linked</span>
              <strong className="plug-asset-summary-value">
                {eligiblePlayCPS.length}
              </strong>
            </div>
            <button
              type="button"
              className={`plug-asset-summary-card plug-asset-summary-card-action ${isDownloadingLog ? 'is-loading' : ''}`}
              onClick={() =>
                downloadFile(
                  '/api/plug-log/export',
                  'plug-phase-log.json',
                  'Plug Phase JSON lifecycle log downloaded successfully.',
                  'Failed to download the lifecycle JSON log.',
                  setIsDownloadingLog
                )
              }
              disabled={isDownloadingLog}
            >
              <span className="plug-asset-summary-label">Lifecycle log</span>
              <strong className="plug-asset-summary-action-value">
                {isDownloadingLog ? 'Exporting...' : 'Export JSON'}
              </strong>
            </button>
            <button
              type="button"
              className={`plug-asset-summary-card plug-asset-summary-card-action ${isDownloadingPdf ? 'is-loading' : ''}`}
              onClick={() =>
                downloadFile(
                  '/api/plug-log/export-pdf',
                  'plug-phase-log-report.pdf',
                  'Plug Phase PDF lifecycle report downloaded successfully.',
                  'Failed to download the lifecycle PDF report.',
                  setIsDownloadingPdf
                )
              }
              disabled={isDownloadingPdf}
            >
              <span className="plug-asset-summary-label">Lifecycle report</span>
              <strong className="plug-asset-summary-action-value">
                {isDownloadingPdf ? 'Exporting...' : 'Export PDF'}
              </strong>
            </button>
          </div>
        </div>

        <div className="button-group plug-asset-actions">
          <button type="button" onClick={handlePickFile}>Load AAS manually...</button>
          <button
            type="button"
            className="play-dashboard-btn"
            onClick={openPlugApiModal}
            title="Inspect GET /api/acsm/plug"
          >
            Plug Services
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            style={{ display: 'none' }}
            aria-label="Select CPS JSON file"
          />
        </div>

        {statusMsg ? <div className="plug-feedback plug-feedback-success" role="status">{statusMsg}</div> : null}
        {errorMsg ? <div className="plug-feedback plug-feedback-error" role="alert">{errorMsg}</div> : null}
      </div>

      <div className="plug-phase-scroll-content plug-asset-section">
        <div className="plug-asset-section-header">
          <h3>Lifecycle registry</h3>
          <span className="plug-asset-section-caption">Registered industrial assets and lifecycle evidence</span>
        </div>

        {availableCPSNames.length ? (
          <div className="plug-asset-grid">
            {availableCPSNames.map((name) => {
              const cps = cpsByName[name] || null;
              const projectedAsset = plugProjectedAssets.find((asset) =>
                normalizeCpsKey(asset?.cps?.cpsId || asset?.cps?.id) === normalizeCpsKey(cps?.id)
              ) || null;
              const cardTitle = formatCpsCardTitle({ cpsId: cps?.id, name });
              const maintenanceInProgress = !!cps?.maintenance?.inProgress;
              const lifecyclePhase = String(
                projectedAsset?.cps?.lifecyclePhase || projectedAsset?.cps?.lifecycle?.currentPhase ||
                cps?.lifecyclePhase || cps?.lifecycle?.currentPhase || ''
              ).toLowerCase();

              const lifecycleEvidence = getEvidenceForCps(plugLifecycleEvents, cps);
              const projectedGovernance = projectedAsset?.governance || null;
              const semanticIdentification = projectedAsset?.semanticIdentification || null;
              const projectedProfile = projectedGovernance?.activeProfile || null;
              const contextProfile = governanceProfiles[normalizeCpsKey(cps?.id)] || cps?.governanceProfile || null;
              const governanceProfile = sameGovernanceIdentity(contextProfile, projectedProfile)
                ? contextProfile
                : projectedProfile || contextProfile;
              const authoritativeProfile = projectedProfile || governanceProfile;
              const inPlay = lifecyclePhase === 'play';
              const governanceGate = playAuthorizations[normalizeCpsKey(cps?.id)] || null;
              const governanceApproved = governancePermitsPlay({
                registered: Boolean(cps?.id), profile: governanceProfile, gate: governanceGate,
              });

              return (
                <article key={name} className="plug-asset-card">
                  <div className="plug-asset-card-topbar">
                    <div className="plug-asset-card-titleblock">
                      <div className="plug-asset-card-identity-row">
                        <span className="plug-asset-card-eyebrow">{txt(cps?.id, 'CPS')}</span>
                        <span className={`plug-asset-state-badge ${getLifecycleBadgeClass({ inPlay, maintenanceInProgress })}`}>
                          {getLifecycleBadgeLabel({
                            inPlay,
                            maintenanceInProgress,
                            lifecyclePhase,
                            hasActivePlugCycle: projectedProfile?.plugCycleStatus === 'ACTIVE',
                          })}
                        </span>
                      </div>
                      <h4 className="plug-asset-card-title">{txt(cardTitle)}</h4>
                    </div>

                    <div className="plug-asset-card-actions">
                      {inPlay ? (
                        <button
                          className="exit-btn ppu-action-button ppu-action-unplug"
                          onClick={() => handleUnplug(cps, authoritativeProfile)}
                          disabled={unpluggingCpsId === cps?.id}
                        >
                          {unpluggingCpsId === cps?.id ? 'Unplugging…' : 'Unplug'}
                        </button>
                      ) : lifecyclePhase === 'plug' &&
                          String(governanceProfile?.status || '').toUpperCase() === 'DENIED' ? (
                        <button
                          className="exit-btn ppu-action-button ppu-action-unplug"
                          onClick={() => handleCloseDeniedPlugCycle(cps, governanceProfile)}
                          disabled={unpluggingCpsId === cps?.id || !hasCompleteGovernanceIdentity(governanceProfile, cps?.id)}
                          title="Close this denied Plug cycle through the authorized Unplug lifecycle. The DENIED decision remains in history."
                        >
                          {unpluggingCpsId === cps?.id ? 'Closing…' : 'Close Plug Cycle'}
                        </button>
                      ) : lifecyclePhase === 'plug' ? (
                        <div className="plug-asset-card-action-group">
                              <button
                                className="start-ops-btn ppu-action-button ppu-action-play"
                                onClick={() => handlePlay(cps)}
                                disabled={!governanceApproved}
                                title={governanceApproved
                                  ? 'Start Play using the authorized active Plug cycle.'
                                  : `Play blocked: ${governanceGate?.reason || governanceProfile?.status || 'governance authorization unavailable'}.`}
                              >
                            Play
                          </button>
                        </div>
                      ) : (
                        <button
                          className="start-ops-btn ppu-action-button ppu-action-plug"
                          onClick={() => handlePlug(cps)}
                          disabled={!cps?.id || pluggingCpsId === cps?.id || maintenanceInProgress}
                          title="Start a new Plug lifecycle"
                        >
                          {pluggingCpsId === cps?.id ? 'Plugging…' : 'Plug'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="plug-asset-card-body">
                    <dl className="plug-asset-status-grid">
                      <div>
                        <dt>PPU state</dt>
                        <dd>{txt(lifecyclePhase ? normalizeSupportedPhaseLabel(lifecyclePhase) : null)}</dd>
                      </div>
                      <div>
                        <dt>AAS submodels</dt>
                        <dd>
                          {Array.isArray(cps?.aasMetadata?.submodelRefs)
                            ? cps.aasMetadata.submodelRefs.length
                            : '-'}
                        </dd>
                      </div>
                      <div>
                        <dt>Maintenance evidence</dt>
                        <dd>{lifecycleEvidence.maintenanceCount}</dd>
                      </div>
                    </dl>

                    {projectedGovernance?.consistency === 'INCONSISTENT' ? (
                      <div className="plug-feedback plug-feedback-error" role="alert">
                        Governance cycle inconsistency: {txt(projectedGovernance.reason)}. Controlled reconciliation is required.
                      </div>
                    ) : null}


                    <div className="plug-asset-overview-row">
                      <div className="plug-asset-description-box">
                        <div className="plug-asset-box-title">Asset description</div>
                        <p className="plug-asset-description">
                          {txt(cps?.aasDescription, 'Description not available in AAS')}
                        </p>
                      </div>

                    </div>

                    <section className="plug-asset-functionality plug-semantic-identification">
                      <div className="plug-asset-box-title">Semantic Identification</div>
                      <div className="plug-semantic-summary">
                        <strong className="plug-semantic-status">
                          {semanticIdentification?.status === 'MATCHED' ? <span aria-hidden="true">✓ </span> : null}
                          {txt(semanticIdentification?.status)}
                        </strong>
                        <span className="plug-semantic-category">{semanticCategoryLabel(semanticIdentification?.recognizedCategory)}</span>
                        <span>ECLASS: <strong className="plug-semantic-code">{txt(semanticIdentification?.classificationCode)}</strong></span>
                        <span>
                          Release: <strong className="plug-semantic-code">{txt(semanticIdentification?.eclassRelease)}</strong>
                          {' · '}AAS: <strong className="plug-semantic-code">{semanticIdentification?.aasVersion || semanticIdentification?.aasRevision ? `${txt(semanticIdentification?.aasVersion)}.${txt(semanticIdentification?.aasRevision)}` : '-'}</strong>
                        </span>
                      </div>
                      <details className="plug-semantic-details">
                        <summary>Semantic details</summary>
                        <dl className="plug-asset-status-grid plug-semantic-details-grid">
                          <div><dt>Classification Name</dt><dd>{txt(semanticIdentification?.classificationName)}</dd></div>
                          <div><dt>Class IRDI</dt><dd><code>{txt(semanticIdentification?.classIrdi)}</code></dd></div>
                          <div><dt>Operational Category</dt><dd>{semanticCategoryLabel(semanticIdentification?.operationalCategory)}</dd></div>
                          <div><dt>Classification Approval</dt><dd>{txt(semanticIdentification?.classificationStatus)}</dd></div>
                          <div><dt>Approval Scope</dt><dd>{txt(semanticIdentification?.approvalScope)}</dd></div>
                          <div><dt>Metadata Source</dt><dd>{txt(semanticIdentification?.source)}</dd></div>
                          <div><dt>Content Hash</dt><dd><code>{txt(semanticIdentification?.contentHash)}</code></dd></div>
                          <div><dt>Informational only</dt><dd>{semanticIdentification?.informationalOnly ? 'Yes' : 'No'}</dd></div>
                          <div><dt>Loaded AAS comparison</dt><dd>{txt(semanticIdentification?.loadedAasComparison?.status)}</dd></div>
                          {semanticIdentification?.absenceReason ? (
                            <div><dt>Absence reason</dt><dd>{txt(semanticIdentification.absenceReason.code)}</dd></div>
                          ) : null}
                        </dl>
                        {semanticIdentification?.loadedAasComparison?.limitation ? <p>{txt(semanticIdentification.loadedAasComparison.limitation)}</p> : null}
                      </details>
                    </section>

                    <section className="plug-asset-functionality">
                      <div className="plug-asset-box-title">CPS Functionality</div>
                      <button
                        type="button"
                        className="restart-btn play-primary-action plug-cps-functionality-button"
                        onClick={() => setFunctionalityModalCps(cps)}
                        title={`Open AAS functionality declared for ${txt(name)}`}
                      >
                        CPS Functionality
                      </button>
                    </section>

                    {lifecyclePhase === 'plug' && hasCompleteGovernanceIdentity(governanceProfile, cps?.id) ? (
                      <GovernanceConfiguration
                        cps={{ ...cps, governanceProfile }}
                        onReview={handleReviewGovernance}
                        isOpen={false}
                        isLoading={governancePanelLoading}
                      />
                    ) : null}

                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="plug-empty-state">No CPS currently registered in Plug Phase.</div>
        )}
      </div>

      <CpsFunctionalityPanel
        cps={functionalityModalCps}
        open={Boolean(functionalityModalCps)}
        onClose={() => setFunctionalityModalCps(null)}
      />

      {governanceModal && typeof document !== 'undefined' ? createPortal(
        <div
          className="modal-overlay governance-modal-overlay"
          role="presentation"
          onClick={() => setGovernanceModal(null)}
        >
          <div
            className="modal governance-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Governance Profile"
            onClick={(event) => event.stopPropagation()}
          >
            <GovernanceConfiguration
              cps={governanceModal.cps}
              isOpen
              isLoading={governancePanelLoading}
              errorMessage={governancePanelError}
              onSave={handleSaveGovernance}
              onCreateRevision={handleCreateGovernanceRevision}
              onApprove={handleApproveGovernance}
              onReject={handleRejectGovernance}
              onClose={() => setGovernanceModal(null)}
              diagnosticEnabled={process.env.NODE_ENV === 'development'}
            />
          </div>
        </div>,
        document.body
      ) : null}

      {plugApiModalOpen ? (
        <div className="modal-overlay" role="presentation" onClick={closePlugApiModal}>
          <div
            className="modal play-api-modal plug-api-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plug-api-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="plug-api-modal-title" className="details-modal-title">Plug Services API</h3>
            <div className="play-api-meta">
              <div><strong>Endpoint:</strong> <code>GET /api/acsm/plug</code></div>
              <div>
                <strong>Status:</strong>{' '}
                {plugApiInspection.httpStatus
                  ? `${plugApiInspection.httpStatus}${plugApiInspection.httpStatus === 200 ? ' OK' : ''}`
                  : '—'}
              </div>
              <div><strong>Last update:</strong> {plugApiInspection.data?.timestamp || '—'}</div>
              <div><strong>Source:</strong> ACSM Plug Services</div>
            </div>

            {plugApiInspection.state === 'loading' ? (
              <div className="play-api-message" role="status">Loading Plug API...</div>
            ) : null}
            {plugApiInspection.state === 'error' ? (
              <div className="play-api-error" role="alert">
                <strong>Unable to load GET /api/acsm/plug</strong>
                <span>
                  {plugApiInspection.httpStatus ? `HTTP ${plugApiInspection.httpStatus}: ` : ''}
                  {plugApiInspection.error}
                </span>
              </div>
            ) : null}
            {plugApiInspection.state === 'success' ? (
              <div className="plug-api-content">
                <section className="play-api-service-mapping plug-api-service-mapping" aria-labelledby="plug-api-mapping-title">
                  <h4 id="plug-api-mapping-title">Service Mapping</h4>
                  <div className="play-api-mapping-grid">
                    <div className="play-api-mapping-heading">Phase Service</div>
                    <div className="play-api-mapping-heading">API Field</div>
                    {PLUG_SERVICE_MAPPING.map(([service, field]) => (
                      <React.Fragment key={service}>
                        <div className="play-api-mapping-service">{service}</div>
                        <code className="play-api-mapping-field">{field}</code>
                      </React.Fragment>
                    ))}
                  </div>
                </section>
                <pre className="play-api-json plug-api-json">{JSON.stringify(plugApiInspection.data, null, 2)}</pre>
              </div>
            ) : null}

            <div className="modal-footer play-api-modal-footer">
              {plugApiCopyFeedback ? <span className="play-api-copy-feedback">{plugApiCopyFeedback}</span> : null}
              <button
                className="play-dashboard-btn"
                onClick={loadPlugApiInspection}
                disabled={plugApiInspection.state === 'loading'}
              >
                Refresh
              </button>
              <button
                className="play-dashboard-btn"
                onClick={copyPlugApiJson}
                disabled={plugApiInspection.state !== 'success' || !plugApiInspection.data}
              >
                Copy JSON
              </button>
              <button className="modal-cancel-btn" onClick={closePlugApiModal}>Close</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
