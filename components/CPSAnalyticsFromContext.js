'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useCPSContext } from '../context/CPSContext';
import CPSDashboard from './CPSDashboard';
import {
  getPhysicalContractState,
  getPhysicalContractFreshness,
} from '../lib/acsm/physicalIndicatorContracts.mjs';
import GenerativeAIInterpretationPanel from './GenerativeAIInterpretationPanel';
import {
  getActiveAcsmConfig,
  getManagedCpsIdsForAcsm,
  normalizeCpsId,
} from '../lib/acsm/config';
import { buildLevel1KnowledgePackage } from '../lib/ai/knowledgePackages';
import {
  appendCognitiveSnapshot,
  createCognitiveSnapshot,
  summarizeCognitiveMemory,
} from '../services/memory/hierarchicalCognitiveMemoryService';
import { sanitizeTextEncoding } from '../lib/text/sanitizeTextEncoding';
import { buildLevel1PersistenceSignature } from '../lib/hcm/level1Persistence.mjs';
import {
  buildLevel1CategoricalSignature,
  evaluateLevel1Persistence,
  LEVEL1_MIN_PERSISTENCE_INTERVAL_MS,
} from '../lib/hcm/level1PersistencePolicy.mjs';
import {
  normalizeCpsLai1Health,
  normalizeCpsLai1Prediction,
} from '../lib/hcm/cpsLai1EpisodeContext.mjs';
import { buildCpsLai1CognitiveProvenance } from '../lib/hcm/cognitiveProvenance.mjs';

const LEVEL1_CHECKPOINT_PREFIX = 'hcm_level1_persistence_checkpoint_';

const hasObjectContent = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;

const hasMinimumLevel1Evidence = (analytics = {}, knowledgePackage = {}) =>
  knowledgePackage.oee !== undefined ||
  knowledgePackage.availability !== undefined ||
  hasObjectContent(analytics.oee) ||
  hasObjectContent(analytics.telemetry) ||
  hasObjectContent(analytics.rawTelemetry) ||
  hasObjectContent(analytics.learning) ||
  hasObjectContent(analytics.reasoning) ||
  hasObjectContent(analytics.prediction) ||
  analytics.recommendation !== undefined;

export default function CPSAnalyticsFromContext({
  cpsId = getActiveAcsmConfig().defaultCpsId,
  title = 'OEE & Learning',
}) {
  const {
    acsmConfig,
    availableCPS = [],
    addedCPS = [],
    playPhaseCPS = [],
    cpsAnalytics = {},
    cpsAdaptiveIntelligence = {},
    getCanonicalOperationalState,
    configurePhysicalOee,
    mqttConnected,
  } = useCPSContext();
  const lastLevel1SnapshotSignatureRef = useRef('');
  const lastLevel1CategoricalSignatureRef = useRef('');
  const lastLevel1PersistedAtRef = useRef(0);
  const lastLevel1AttemptAtRef = useRef(0);
  const pendingLevel1SnapshotSignatureRef = useRef('');
  const deferredLevel1PersistenceTimerRef = useRef(null);
  const checkpointCpsIdRef = useRef('');
  const level1PersistenceInputRef = useRef(null);
  const [level1MemorySamples, setLevel1MemorySamples] = useState(0);
  const [hcmPersistence, setHcmPersistence] = useState({ status: 'idle', repositoryId: '' });
  const [deferredEnhancementsReady, setDeferredEnhancementsReady] = useState(false);
  const fallbackConfig = getActiveAcsmConfig();
  const activeConfig = acsmConfig?.id ? acsmConfig : fallbackConfig;
  const allowedCpsIds = getManagedCpsIdsForAcsm(activeConfig);
  const defaultCpsId = normalizeCpsId(activeConfig?.defaultCpsId || fallbackConfig.defaultCpsId);
  const normalizedRequestedCpsId = normalizeCpsId(cpsId);
  const effectiveCpsId = allowedCpsIds.includes(normalizedRequestedCpsId)
    ? normalizedRequestedCpsId
    : defaultCpsId;

  if (!allowedCpsIds.includes(normalizedRequestedCpsId)) {
    console.warn('[ACSM Analytics] CPSAnalyticsFromContext received an out-of-scope cpsId.', {
      requestedId: cpsId,
      normalizedRequestedId: normalizedRequestedCpsId,
      allowedCpsIds,
      defaultCpsId,
      resolvedCpsId: effectiveCpsId,
    });
  }

  const analytics = useMemo(
    () => cpsAnalytics[effectiveCpsId] || {},
    [cpsAnalytics, effectiveCpsId]
  );
  const adaptiveIntelligence = useMemo(
    () => cpsAdaptiveIntelligence?.[effectiveCpsId],
    [cpsAdaptiveIntelligence, effectiveCpsId]
  );
  const cps = useMemo(() => {
    const candidates = [...playPhaseCPS, ...addedCPS, ...availableCPS];
    return (
      candidates.find((item) => {
        const ids = [
          item?.id,
          item?.cpsId,
          item?.topic,
          item?.baseTopic,
          item?.lifecycle?.cpsId,
          item?.lifecycle?.baseTopic,
        ];
        return ids.some((id) => normalizeCpsId(id) === effectiveCpsId);
      }) || null
    );
  }, [addedCPS, availableCPS, effectiveCpsId, playPhaseCPS]);
  const hasData = Object.keys(analytics).length > 0;
  const isPhysicalLai = ['cpslai1', 'cpslai2', 'cpslai3'].includes(effectiveCpsId);
  const isCanonicalPhysicalCps = ['cpslai2', 'cpslai3'].includes(effectiveCpsId);

  // Presentation-only projection. No modification of lifecycle or persisted state.
  const dashboardCps = useMemo(() => {
    if (!isCanonicalPhysicalCps || !cps) return cps;

    const monitoring = cps.physicalMonitoring || {};
    const state = getPhysicalContractState(monitoring);

    const ready =
      state.fresh === true &&
      monitoring.fresh !== false &&
      state.acquisitionState === 'GOOD';

    const operational = monitoring.oee?.operationalOee;

    const oeeCurrent =
      ready &&
      state.contractFreshness?.oee?.fresh === true &&
      operational?.calculationType === 'OPERATIONAL_OEE_PROXY' &&
      operational?.validity?.evidenceCurrent === true;

    const metrics = oeeCurrent ? operational?.oee || {} : {};
    const health = monitoring.health;

    const healthCurrent =
      ready &&
      state.contractFreshness?.health?.fresh === true &&
      health?.healthType === 'QUALIFIED_PHYSICAL_OPERATIONAL_HEALTH' &&
      health?.method === 'UNWEIGHTED_QUALIFIED_PHYSICAL_CRITERIA_RATIO_V1' &&
      health?.validity?.evidenceCurrent === true;

    const score = healthCurrent
      ? health?.score ?? health?.health ?? health?.current ?? null
      : null;

    const data = monitoring.data;

    const dataCurrent = ready && getPhysicalContractFreshness({
      physicalEvidenceAt: data?.acquiredAt ?? data?.collectedAt
    }).fresh;

    return {
      ...cps,
      oee: {
        value: metrics.current ?? null,
        current: metrics.current ?? null,
        availability: metrics.availability ?? null,
        performance: metrics.performance ?? null,
        quality: metrics.quality ?? null,
        calculationState: operational?.calculationState ?? 'INSUFFICIENT_EVIDENCE',
        lastUpdate: oeeCurrent
          ? operational?.validity?.calculatedAt ?? null
          : null
      },
      health: {
        ...(healthCurrent ? health : {}),
        score,
        label: healthCurrent
          ? health?.healthState ?? 'UNKNOWN'
          : 'UNAVAILABLE',
        lastUpdate: healthCurrent
          ? health?.lastValidAt ?? health?.calculatedAt ?? null
          : null
      },
      operationalData: dataCurrent
        ? { ...data.data, operationMode: data.operationMode }
        : {},
      globalState: {
        ...(cps.globalState || {}),
        healthScore: score,
        healthLabel: healthCurrent ? health?.healthState : 'UNAVAILABLE',
        lastUpdate: ready ? state.evidenceAt : null
      }
    };
  }, [cps, isCanonicalPhysicalCps]);

  const dashboardAnalytics = isCanonicalPhysicalCps ? {} : analytics;
  const safeTitle = sanitizeTextEncoding(title, { fallback: 'OEE & Learning' });
  const level1KnowledgePackage = useMemo(
    () =>
      buildLevel1KnowledgePackage({
        cpsId: effectiveCpsId,
        analytics,
        adaptiveIntelligence,
      }),
    [adaptiveIntelligence, analytics, effectiveCpsId]
  );
  const level1CognitiveSignature = useMemo(
    () =>
      hasMinimumLevel1Evidence(analytics, level1KnowledgePackage)
        ? buildLevel1PersistenceSignature({
            cpsId: effectiveCpsId,
            knowledge: level1KnowledgePackage,
          })
        : '',
    [analytics, effectiveCpsId, level1KnowledgePackage]
  );
  const level1CategoricalSignature = useMemo(
    () => buildLevel1CategoricalSignature({ analytics, knowledge: level1KnowledgePackage }),
    [analytics, level1KnowledgePackage]
  );

  if (typeof window !== 'undefined' && checkpointCpsIdRef.current !== effectiveCpsId) {
    checkpointCpsIdRef.current = effectiveCpsId;
    try {
      const checkpoint = JSON.parse(
        window.localStorage.getItem(`${LEVEL1_CHECKPOINT_PREFIX}${effectiveCpsId}`) || '{}'
      );
      lastLevel1SnapshotSignatureRef.current = String(checkpoint.semanticSignature || '');
      lastLevel1CategoricalSignatureRef.current = String(checkpoint.categoricalSignature || '');
      lastLevel1PersistedAtRef.current = Number(checkpoint.persistedAt) || 0;
    } catch {
      lastLevel1SnapshotSignatureRef.current = '';
      lastLevel1CategoricalSignatureRef.current = '';
      lastLevel1PersistedAtRef.current = 0;
    }
  }
  level1PersistenceInputRef.current = {
    activeConfigId: activeConfig?.id || 'acsm',
    analytics,
    effectiveCpsId,
    level1KnowledgePackage,
    cps,
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setDeferredEnhancementsReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    // CPS-LAI-01 physical Analytics is descriptive-only in this stage. It must
    // not create cognitive/HCM knowledge from unvalidated learning outputs.
    if (isPhysicalLai) return undefined;
    if (!level1CognitiveSignature) return;
    const persistenceInput = level1PersistenceInputRef.current;
    if (!persistenceInput) return;
    const {
      analytics,
      effectiveCpsId: persistenceCpsId,
      level1KnowledgePackage,
      cps,
    } = persistenceInput;
    const oee = analytics?.oee || {};
    const learning = analytics?.learning || {};
    const reasoning = analytics?.reasoning || {};
    const evidence =
      analytics?.evidence ||
      learning?.basis ||
      analytics?.basis ||
      analytics?.timeSeriesFeatures?.quickSignals ||
      {};
    const source = persistenceCpsId;
    const confidence =
      level1KnowledgePackage.confidence ?? learning?.confidence ?? analytics?.confidence ?? null;
    const riskLevel =
      level1KnowledgePackage.riskLevel ?? analytics?.riskLevel ?? learning?.riskLevel ?? null;
    const health = persistenceCpsId === 'cpslai1' ? normalizeCpsLai1Health(cps?.health) : null;
    const prediction = persistenceCpsId === 'cpslai1'
      ? normalizeCpsLai1Prediction(analytics?.prediction)
      : null;
    const provenance = persistenceCpsId === 'cpslai1'
      ? buildCpsLai1CognitiveProvenance(analytics)
      : null;

    const persistSnapshot = async (attempt = 1) => {
      if (attempt === 1) {
        if (pendingLevel1SnapshotSignatureRef.current === level1CognitiveSignature) return;
        pendingLevel1SnapshotSignatureRef.current = level1CognitiveSignature;
        lastLevel1AttemptAtRef.current = Date.now();
      }

      const snapshot = createCognitiveSnapshot({
      level: 'level1',
      source,
      target: persistenceInput.activeConfigId,
      observed: {
        telemetry: analytics?.telemetry || analytics?.rawTelemetry || {},
        ...(health ? { health } : {}),
        rawMetrics: {
          oee,
          statistics: analytics?.statistics || {},
        },
      },
      knowledge: {
        oee: level1KnowledgePackage.oee,
        availability: level1KnowledgePackage.availability,
        performance: level1KnowledgePackage.performance,
        quality: level1KnowledgePackage.quality,
        localAssessment: level1KnowledgePackage,
      },
      learning: {
        learningPattern: level1KnowledgePackage.learningPattern || learning?.type,
        trend: analytics?.trend || learning?.trend,
        driftScore: analytics?.driftScore || learning?.driftScore,
        anomalyScore: analytics?.anomalyScore || learning?.anomalyScore,
        confidence,
      },
      reasoning: {
        dominantLoss: level1KnowledgePackage.dominantLoss || reasoning?.dominantLoss,
        probableCause: reasoning?.probableCause,
        evidence,
        recommendation: level1KnowledgePackage.recommendation || reasoning?.recommendation,
      },
      prediction: {
        ...(prediction || {}),
        ...(level1KnowledgePackage.forecastOEE !== undefined
          ? { forecastOEE: level1KnowledgePackage.forecastOEE }
          : {}),
        ...(analytics?.expectedState || analytics?.predictedState
          ? { expectedState: analytics?.expectedState || analytics?.predictedState }
          : {}),
        ...(riskLevel ? { risk: riskLevel } : {}),
      },
      decision: {},
      feedback: {},
      effectiveness: {},
      metadata: {
        originTopic: `${source}/analytics`,
        relatedTopics: [`${source}/oee`, `${source}/learning`],
        inputMessageTypes: ['cps_oee', 'cps_learning'],
        confidence,
        riskLevel,
        window: analytics?.window || analytics?.statistics?.window || {},
        ...(provenance ? { provenance } : {}),
      },
      });

      const memory = appendCognitiveSnapshot('level1', source, snapshot);
      setLevel1MemorySamples(memory.length);
      setHcmPersistence((current) => ({ ...current, status: 'saving', error: '' }));

      try {
        const response = await fetch('/api/hcm/knowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cpsId: source,
            source: 'level1',
            timestamp: snapshot.timestamp,
            originalKnowledge: snapshot,
          }),
        });
        const data = await response.json().catch(() => null);
        if (response.ok && data?.persisted && data?.knowledgeItem?.knowledgeId) {
          lastLevel1SnapshotSignatureRef.current = level1CognitiveSignature;
          lastLevel1CategoricalSignatureRef.current = level1CategoricalSignature;
          lastLevel1PersistedAtRef.current = Date.now();
          pendingLevel1SnapshotSignatureRef.current = '';
          try {
            window.localStorage.setItem(
              `${LEVEL1_CHECKPOINT_PREFIX}${source}`,
              JSON.stringify({
                semanticSignature: level1CognitiveSignature,
                categoricalSignature: level1CategoricalSignature,
                persistedAt: lastLevel1PersistedAtRef.current,
              })
            );
          } catch {
            // The server-side HCM remains authoritative when browser storage is unavailable.
          }
          setHcmPersistence({
            status: 'persisted',
            repositoryId: data?.repository?.repositoryId || '',
            error: '',
          });
          window.dispatchEvent(
            new CustomEvent('hcm:knowledge-persisted', {
              detail: { cpsId: source, knowledgeId: data.knowledgeItem.knowledgeId },
            })
          );
          return;
        }
        throw new Error(
          response.ok
            ? 'HCM persistence response did not confirm the stored knowledge item.'
            : `HTTP ${response.status}: ${data?.error || 'Level 1 persistence failed.'}`
        );
      } catch (error) {
        if (attempt < 3) {
          setHcmPersistence((current) => ({ ...current, status: 'retrying', error: '' }));
          window.setTimeout(() => persistSnapshot(attempt + 1), attempt * 1000);
          return;
        }
        pendingLevel1SnapshotSignatureRef.current = '';
        setHcmPersistence({ status: 'error', repositoryId: '', error: error?.message || 'Persistence failed.' });
        console.error('[ACSM Analytics] Failed to persist the Level 1 snapshot in HCM.', error);
      }
    };

    const isCpsLai1 = persistenceCpsId === 'cpslai1';
    const gate = isCpsLai1
      ? evaluateLevel1Persistence({
          semanticSignature: level1CognitiveSignature,
          categoricalSignature: level1CategoricalSignature,
          lastSemanticSignature: lastLevel1SnapshotSignatureRef.current,
          lastCategoricalSignature: lastLevel1CategoricalSignatureRef.current,
          lastPersistedAt: Math.max(
            lastLevel1PersistedAtRef.current,
            lastLevel1AttemptAtRef.current
          ),
          minimumIntervalMs: LEVEL1_MIN_PERSISTENCE_INTERVAL_MS,
        })
      : { persist: true, reason: 'non_cpslai1', delayMs: 0 };

    if (deferredLevel1PersistenceTimerRef.current) {
      window.clearTimeout(deferredLevel1PersistenceTimerRef.current);
      deferredLevel1PersistenceTimerRef.current = null;
    }
    if (gate.persist) {
      void persistSnapshot();
    } else if (Number.isFinite(gate.delayMs)) {
      deferredLevel1PersistenceTimerRef.current = window.setTimeout(() => {
        deferredLevel1PersistenceTimerRef.current = null;
        void persistSnapshot();
      }, gate.delayMs);
    }

    return () => {
      if (deferredLevel1PersistenceTimerRef.current) {
        window.clearTimeout(deferredLevel1PersistenceTimerRef.current);
        deferredLevel1PersistenceTimerRef.current = null;
      }
    };
  }, [
    effectiveCpsId,
    level1CategoricalSignature,
    level1CognitiveSignature,
  ]);

  useEffect(() => {
    if (!effectiveCpsId) return;
    try {
      setLevel1MemorySamples(summarizeCognitiveMemory('level1', effectiveCpsId).samples);
    } catch {
      setLevel1MemorySamples(0);
    }
  }, [effectiveCpsId]);

  if (!hasData && !isPhysicalLai) {
    return (
      <div
        style={{
          border: '1px solid #e2e8f0',
          borderRadius: 24,
          padding: 24,
          background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
          boxShadow: '0 16px 40px rgba(15,23,42,0.06)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>ACSM Analytics</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>{safeTitle}</div>
            <div style={{ marginTop: 8, color: '#475569' }}>
              CPS ID: <strong>{effectiveCpsId}</strong>
            </div>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '8px 14px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 800,
              color: '#92400e',
              background: '#fef3c7',
              border: '1px solid #fcd34d',
            }}
          >
            Waiting for MQTT
          </span>
        </div>

        <div style={{ color: '#475569', lineHeight: 1.8 }}>
          Awaiting MQTT analytics telemetry for the selected CPS.
        </div>

        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              background: '#0f172a',
              color: '#e2e8f0',
              fontFamily: 'monospace',
            }}
          >
            {effectiveCpsId}/oee
          </div>
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              background: '#0f172a',
              color: '#e2e8f0',
              fontFamily: 'monospace',
            }}
          >
            {effectiveCpsId}/learning
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 12, display: 'grid', gap: 12 }}>

      <CPSDashboard
        cpsId={effectiveCpsId}
        cps={dashboardCps}
        analytics={dashboardAnalytics}
        adaptiveIntelligence={adaptiveIntelligence}
        getCanonicalOperationalState={getCanonicalOperationalState}
      />
      {!isPhysicalLai && hasData && deferredEnhancementsReady && <GenerativeAIInterpretationPanel
        level="level1"
        contextType="operational"
        knowledgePackage={level1KnowledgePackage}
        language="en"
        outputType="summary"
        title="Generative AI Interpretation - Level 1 Operational Intelligence"
      />}
      {!isPhysicalLai && hasData && <div style={{ color: '#64748b', fontSize: 12, fontWeight: 800 }}>
        Cognitive Memory: {level1MemorySamples} snapshots | HCM: {hcmPersistence.status}
        {hcmPersistence.repositoryId ? ` (${hcmPersistence.repositoryId})` : ''}
        {hcmPersistence.status === 'error' ? ` — ${hcmPersistence.error}` : ''}
      </div>}
    </div>
  );
}
