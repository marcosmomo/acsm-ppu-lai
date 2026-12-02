import { systemAnalyticsOperations } from './systemAnalyticsOperations.mjs';

export const calculateSystemAnalytics = ({
  knowledgeStore,
  registry = {},
  playStates = null,
  oeeState = null,
  systemHistory = {},
  activeAcsm,
  limits = { maxSystemSnapshots: 500, maxSystemLearningHistory: 500 },
  operations = {},
} = {}) => {
  // playStates and oeeState are explicit interface inputs. The current contract
  // carries their canonical values inside registry and knowledgeStore snapshots.
  void playStates;
  void oeeState;
  const store = structuredClone(knowledgeStore || { cps: {}, system: {} });
  store.cps ||= {};
  store.system ||= {};
  store.system.snapshots ||= Array.isArray(systemHistory?.snapshots) ? systemHistory.snapshots : [];
  store.system.learningHistory ||= Array.isArray(systemHistory?.learningHistory) ? systemHistory.learningHistory : [];
  const registrySnapshot = registry || {};
  const resolvedOperations = { ...systemAnalyticsOperations, ...operations };
  const {
    buildGlobalCpsMetrics, keepManagedValue, isKnowledgeEntryInPlay, emptySystemAnalytics,
    getLatestPlaySnapshot, nullableMean, filterContributionRanking,
    computeCriticalityFromSnapshot, toNumber, normalizeManagedArrayEntries, mean,
    classifyGlobalPattern, inferRiskLevel, normalizeSystemAnalytics, nowTs, clampArray,
    buildSystemLearning, buildSystemIntelligence,
  } = resolvedOperations;
    const globalCpsMetrics = buildGlobalCpsMetrics(store, registrySnapshot);
    const cpsEntries = Object.values(store.cps || {}).filter(
      (entry) =>
        keepManagedValue(entry?.cpsId || entry?.baseTopic, activeAcsm) &&
        isKnowledgeEntryInPlay(entry, registrySnapshot)
    );

    if (!cpsEntries.length) {
      const empty = emptySystemAnalytics();
      return { analytics: empty, systemHistory: store.system, empty: true };
    }

    const latest = cpsEntries.map((c) => getLatestPlaySnapshot(c)).filter(Boolean);

    if (!latest.length) {
      const empty = emptySystemAnalytics();
      return { analytics: empty, systemHistory: store.system, empty: true };
    }

    const globalOEE = {
      availability: nullableMean(latest.map((x) => x?.oee?.availability)),
      performance: nullableMean(latest.map((x) => x?.oee?.performance)),
      quality: nullableMean(latest.map((x) => x?.oee?.quality)),
      oee: nullableMean(
        latest.map((x) => x?.oee?.oee ?? x?.oee?.value ?? x?.oee?.current ?? x?.oee)
      ),
    };
    const eligibleCpsIds = latest.map((snap) => snap.cpsId).filter(Boolean).sort();
    const sameEligiblePopulation = (snapshot) => {
      const ids = Array.isArray(snapshot?.participantCpsIds)
        ? snapshot.participantCpsIds.filter(Boolean).sort()
        : [];
      return (
        ids.length === eligibleCpsIds.length &&
        ids.every((id, index) => id === eligibleCpsIds[index])
      );
    };

    const criticalityRanking = filterContributionRanking(
      latest.map((snap) => ({
        cpsId: snap.cpsId,
        cpsName: snap.cpsName,
        baseTopic: snap.baseTopic,
        dominantLoss:
          snap?.reasoning?.dominantLoss ??
          snap?.reasoning?.dominantLossNow ??
          snap?.learning?.dominantLoss ??
          null,
        score: computeCriticalityFromSnapshot(snap),
      }))
      .sort((a, b) => b.score - a.score),
    activeAcsm
  );

    const criticalCPS = criticalityRanking[0] || null;

    let bottleneck = null;
    latest.forEach((snap) => {
      const cycle = toNumber(snap?.operationalData?.cycleTimeMs, -1);
      if (cycle < 0) return;
      if (!bottleneck || cycle > bottleneck.cycleTimeMs) {
        bottleneck = {
          cpsId: snap.cpsId,
          cpsName: snap.cpsName,
          cycleTimeMs: cycle,
          reason: 'highest_cycle_time',
        };
      }
    });

    const cycles = latest
      .map((x) => toNumber(x?.operationalData?.cycleTimeMs))
      .filter((x) => Number.isFinite(x) && x > 0);

    const synchronizationIssue =
      cycles.length >= 2 ? Math.max(...cycles) / Math.min(...cycles) > 1.5 : false;

    const oees = latest
      .map((x) => toNumber(x?.oee?.oee ?? x?.oee?.value ?? x?.oee?.current ?? x?.oee))
      .filter((x) => Number.isFinite(x));

    const cascadeEffect =
      oees.length >= 2
        ? Math.max(...oees) - Math.min(...oees) < 0.08 && mean(oees) < 0.75
        : false;

    const dominantLosses = normalizeManagedArrayEntries(latest.map((snap) => {
      const availabilityLoss = Math.max(0, 1 - (toNumber(snap?.oee?.availability, 0) || 0));
      const performanceLoss = Math.max(0, 1 - (toNumber(snap?.oee?.performance, 0) || 0));
      const qualityLoss = Math.max(0, 1 - (toNumber(snap?.oee?.quality, 0) || 0));

      const dominantDimension =
        availabilityLoss >= performanceLoss && availabilityLoss >= qualityLoss
          ? 'availability'
          : performanceLoss >= availabilityLoss && performanceLoss >= qualityLoss
            ? 'performance'
            : 'quality';

      return {
        cpsId: snap.cpsId,
        cpsName: snap.cpsName,
        availabilityLoss: Number(availabilityLoss.toFixed(4)),
        performanceLoss: Number(performanceLoss.toFixed(4)),
        qualityLoss: Number(qualityLoss.toFixed(4)),
        dominantDimension,
      };
    }));

    const recentSnapshots = (store.system.snapshots || []).filter(sameEligiblePopulation);
    const predictedGlobalOEE =
      recentSnapshots.length >= 1
        ? (() => {
            const last = toNumber(recentSnapshots.at(-1)?.globalOEE?.oee, globalOEE.oee);
            if (last === null) return null;
            const prev = toNumber(recentSnapshots.at(-2)?.globalOEE?.oee, last);
            return Number(Math.max(0, Math.min(1, last + (last - prev))).toFixed(4));
          })()
        : null;

    const learnedPattern = classifyGlobalPattern(
      globalOEE.oee,
      cascadeEffect,
      synchronizationIssue
    );

    const riskLevel = inferRiskLevel(
      globalOEE.oee,
      predictedGlobalOEE,
      criticalCPS?.score || 0,
      cascadeEffect
    );

    let confidence = 0.6;
    if (latest.length >= 3) confidence += 0.1;
    if (predictedGlobalOEE !== null) confidence += 0.1;
    if (criticalCPS?.score >= 0.4) confidence += 0.1;
    if (cascadeEffect || synchronizationIssue) confidence += 0.1;
    confidence = Number(Math.min(0.95, confidence).toFixed(2));

    const bottleneckMigrating =
      recentSnapshots.length >= 2
        ? new Set(
            recentSnapshots
              .slice(-3)
              .map((s) => s?.bottleneck?.cpsId)
              .filter(Boolean)
          ).size > 1
        : false;

    const recommendation = criticalCPS?.cpsId
      ? riskLevel === 'high'
        ? `Prioritize intervention on ${criticalCPS.cpsId} and inspect dominant losses affecting the global OEE.`
        : synchronizationIssue
          ? 'Adjust synchronization between CPS and review handoff timing between assets.'
          : bottleneck?.cpsId
            ? `Monitor ${bottleneck.cpsId} as the current bottleneck and rebalance workload if possible.`
            : 'Maintain current coordination and continue monitoring.'
      : 'Collect more data for system-level recommendation.';

    const explanation =
      `Global OEE is ${(globalOEE.oee * 100).toFixed(1)}%. ` +
      `${criticalCPS?.cpsId ? `${criticalCPS.cpsId} is currently the most critical CPS. ` : ''}` +
      `${bottleneck?.cpsId ? `${bottleneck.cpsId} acts as the current bottleneck. ` : ''}` +
      `${cascadeEffect ? 'There are signs of possible cascade effect across CPS. ' : ''}` +
      `${synchronizationIssue ? 'Cycle mismatch suggests poor synchronization between assets. ' : ''}` +
      `Learned pattern: ${learnedPattern}. Risk level: ${riskLevel}.`;

    const analytics = normalizeSystemAnalytics({
      ts: nowTs(),
      cpsCount: latest.length,
      globalOEE,
      criticalCPS,
      criticalityRanking,
      bottleneck,
      cascadeEffect,
      synchronizationIssue,
      bottleneckMigrating,
      dominantLosses,
      learnedPattern,
      predictedGlobalOEE,
      riskLevel,
      confidence,
      recommendation,
      explanation,
      coordinatorOutput: {
        globalOEE: globalOEE.oee,
        dominantLosses,
        criticalCPS: criticalCPS?.cpsId || null,
        learnedPattern,
        predictedRisk: riskLevel,
        recommendation,
        confidence,
        explanation,
      },
    });

    store.system.snapshots = clampArray(
      [
        ...store.system.snapshots,
        {
          ts: analytics.ts,
          globalOEE,
          criticalCPS,
          bottleneck,
          participantCpsIds: eligibleCpsIds,
          cpsCount: eligibleCpsIds.length,
          cascadeEffect,
          synchronizationIssue,
          learnedPattern,
          riskLevel,
        },
      ],
      limits.maxSystemSnapshots
    );

    store.system.learningHistory = clampArray(
      [
        ...(store.system.learningHistory || []),
        {
          ts: analytics.ts,
          systemOEE: globalOEE.oee,
          systemAvailability: globalOEE.availability,
          systemPerformance: globalOEE.performance,
          systemQuality: globalOEE.quality,
          cpsMetrics: globalCpsMetrics,
        },
      ],
      limits.maxSystemLearningHistory
    );

    const systemLearning = normalizeSystemAnalytics(buildSystemLearning(store.system.learningHistory));

    analytics.learningState = systemLearning.learningState;
    analytics.learningPattern = systemLearning.learningPattern;
    analytics.globalDriftScore = systemLearning.globalDriftScore;
    analytics.predictedSystemOEE = systemLearning.predictedSystemOEE;
    analytics.dominantChronicLoss = systemLearning.dominantChronicLoss;
    analytics.cpsContributionRanking = systemLearning.cpsContributionRanking;
    analytics.recommendation = systemLearning.recommendation || analytics.recommendation;
    analytics.confidence = systemLearning.confidence;
    analytics.derivedLearning = systemLearning.derivedLearning;
    analytics.systemEvidence = systemLearning.systemEvidence;
    analytics.learningConsensus = systemLearning.learningConsensus;
    analytics.fleetDriftIndex = systemLearning.fleetDriftIndex;
    analytics.fleetAnomalyIndex = systemLearning.fleetAnomalyIndex;
    analytics.stabilityIndex = systemLearning.stabilityIndex;
    analytics.supportingSignals = systemLearning.supportingSignals;
    analytics.riskDrivers = systemLearning.riskDrivers;
    analytics.historySummary = systemLearning.historySummary;

    const systemIntelligence = buildSystemIntelligence({
      latest,
      globalOEE,
      criticalityRanking: analytics.criticalityRanking,
      criticalCPS: analytics.criticalCPS,
      dominantLosses: analytics.dominantLosses,
      learnedPattern: analytics.learningPattern || learnedPattern,
      riskLevel: analytics.riskLevel || riskLevel,
      confidence: analytics.confidence,
      systemLearning,
      cascadeEffect,
      synchronizationIssue,
      predictedGlobalOEE: analytics.predictedSystemOEE ?? predictedGlobalOEE,
    });

    analytics.systemLearningModel = systemIntelligence.systemLearningModel;
    analytics.systemEvidenceList = systemIntelligence.systemEvidence;
    analytics.systemCausality = systemIntelligence.systemCausality;
    analytics.criticalityRanking = systemIntelligence.criticalityRanking;
    analytics.criticality = systemIntelligence.criticalityRanking;
    analytics.systemAnomaly = systemIntelligence.systemAnomaly;
    analytics.systemForecast = systemIntelligence.systemForecast;
    analytics.systemReasoning = systemIntelligence.systemReasoning;
    analytics.reasoning = {
      ...(analytics.reasoning || {}),
      ...systemIntelligence.systemReasoning,
      supportingEvidence: systemIntelligence.systemEvidence,
      systemCausality: systemIntelligence.systemCausality,
      systemLearningModel: systemIntelligence.systemLearningModel,
      systemForecast: systemIntelligence.systemForecast,
    };
    analytics.trend = systemIntelligence.trend;
    analytics.recommendation =
      systemIntelligence.systemReasoning?.recommendation || analytics.recommendation;
    analytics.systemEvidence = {
      ...(analytics.systemEvidence || {}),
      narrative: systemIntelligence.systemEvidence,
    };

    analytics.coordinatorOutput = {
      ...(analytics.coordinatorOutput || {}),
      learningState: analytics.learningState,
      learningPattern: analytics.learningPattern,
      globalDriftScore: analytics.globalDriftScore,
      predictedSystemOEE: analytics.predictedSystemOEE,
      dominantChronicLoss: analytics.dominantChronicLoss,
      confidence: analytics.confidence,
      recommendation: analytics.recommendation,
      systemLearningModel: analytics.systemLearningModel,
      systemEvidence: analytics.systemEvidenceList,
      systemCausality: analytics.systemCausality,
      criticalityRanking: analytics.criticalityRanking,
      systemAnomaly: analytics.systemAnomaly,
      systemForecast: analytics.systemForecast,
      systemReasoning: analytics.systemReasoning,
    };

    return { analytics, systemHistory: store.system, empty: false };

};
