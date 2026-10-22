const present = (value) => value !== undefined && value !== null && value !== '';
const normalizedState = (value) => String(value || '').trim().toUpperCase();
const numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : null;
const metricText = (label, value) => numeric(value) === null ? null : `${label}=${numeric(value).toFixed(3)}`;

const actionForLoss = ({ dominantLoss, cycleTimeMs }) => {
  if (dominantLoss === 'performance') {
    return present(cycleTimeMs)
      ? 'Investigate the measured performance loss and review the observed cycle-time behavior for human evaluation.'
      : 'Investigate the measured performance loss and correlate it with cycle-time and interruption evidence.';
  }
  if (dominantLoss === 'availability') {
    return 'Investigate the measured availability loss and review recorded stopped-time and alarm evidence.';
  }
  if (dominantLoss === 'quality') {
    return 'Review the Quality proxy provenance and validation evidence before attributing a product-quality cause.';
  }
  return 'Continue monitoring the evidence window and investigate any sustained measured OEE loss.';
};

const recommendedAction = ({ ready, operationalState, alarm, dominantLoss, cycleTimeMs, riskLevel }) => {
  if (!ready) return 'Collect additional valid OEE evidence before evaluating an operational intervention.';
  if (alarm) return 'Inspect the recorded alarm condition and measured dominant loss, then request human evaluation before any operational continuation or Return assessment.';
  if (['STOP', 'STOPPED', 'PAUSED'].includes(operationalState)) {
    return 'Evaluate the recorded stopped condition and dominant loss before considering production continuation.';
  }
  if (operationalState === 'MAINTENANCE') {
    return 'Continue the human-led maintenance evaluation using the current OEE evidence; do not infer Return readiness from this recommendation.';
  }
  if (operationalState === 'RETURN') {
    return 'Evaluate Return readiness against the current OEE evidence and existing human-governance requirements.';
  }
  if (riskLevel === 'low') return 'Continue monitoring the current evidence window and review any sustained change in the dominant measured loss.';
  return actionForLoss({ dominantLoss, cycleTimeMs });
};

const advisoryTextForState = (text, operationalState) => {
  if (['STOP', 'STOPPED', 'PAUSED'].includes(operationalState)) {
    return 'Evaluate the stopped condition and current evidence before any human-authorized production continuation.';
  }
  if (operationalState === 'MAINTENANCE') {
    return 'Continue evidence-based maintenance evaluation; this recommendation does not authorize Return or production continuation.';
  }
  if (operationalState === 'RETURN') {
    return 'Evaluate current evidence for a possible Return; authorization remains subject to the existing human-governance process.';
  }
  return text;
};

const rationale = ({ ready, operationalState, alarm, dominantLoss, cycleTimeMs, learning, prediction, currentMetrics }) => {
  if (!ready) {
    return `The available evidence is insufficient for a confident operational recommendation (${learning?.sampleCount ?? 0} valid aggregated samples; required ${learning?.minimumSamples ?? 'not specified'}). No physical cause is inferred.`;
  }
  const facts = [
    dominantLoss ? `the dominant measured OEE loss is ${dominantLoss}` : null,
    metricText('current OEE', currentMetrics?.oee),
    learning?.metrics?.oee?.trend ? `the measured OEE trend is ${learning.metrics.oee.trend}` : null,
    metricText('anomaly score', learning?.anomalyScore),
    metricText('learning confidence', learning?.confidence),
    metricText('predicted OEE', prediction?.expected?.oee),
    present(cycleTimeMs) ? `the latest aggregated cycle time is ${Number(cycleTimeMs).toFixed(0)} ms` : null,
    operationalState ? `the reported operational state is ${operationalState}` : null,
    `AlarmSignal is ${alarm ? 'active' : 'not active'} in the current evidence`,
  ].filter(Boolean);
  const qualification = dominantLoss === 'quality'
    ? ' Quality is an experimental proxy without a validated reject signal, so it cannot confirm a product defect.'
    : ' These observations support investigation only; they do not confirm a physical or mechanical cause.';
  return `The recommendation is based on ${facts.join(', ')}.${qualification}`;
};

const evidenceReferences = ({ evidence, operationalState, alarm, dominantLoss, cycleTimeMs, learning, prediction, currentMetrics }) => [
  ...(Array.isArray(evidence) ? evidence : present(evidence) ? [evidence] : []),
  operationalState ? `operationalState:${operationalState}` : null,
  `AlarmSignal:${alarm}`,
  dominantLoss ? `dominantLoss:${dominantLoss}` : null,
  metricText('currentOee', currentMetrics?.oee),
  learning?.metrics?.oee?.trend ? `oeeTrend:${learning.metrics.oee.trend}` : null,
  metricText('anomalyScore', learning?.anomalyScore),
  metricText('confidence', learning?.confidence),
  metricText('predictedOee', prediction?.expected?.oee),
  present(cycleTimeMs) ? `cycleTimeMs:${Number(cycleTimeMs).toFixed(0)}` : null,
].filter(Boolean);

export const completeRecommendation = ({ base, reasoning, learning, prediction, operationalState, alarm = false, cycleTimeMs, currentMetrics }) => {
  const state = normalizedState(operationalState);
  const ready = reasoning?.state === 'available' && learning?.ready === true;
  const inputs = {
    ready,
    operationalState: state,
    alarm: alarm === true,
    dominantLoss: reasoning?.dominantLoss || null,
    riskLevel: reasoning?.riskLevel || 'unknown',
    cycleTimeMs,
    learning,
    prediction,
    currentMetrics,
  };
  return {
    ...base,
    text: advisoryTextForState(base?.text, state),
    recommendedAction: recommendedAction(inputs),
    rationale: rationale(inputs),
    evidence: evidenceReferences({ ...inputs, evidence: base?.evidence ?? reasoning?.evidence }),
    execution: base?.execution ?? 'not_applicable',
  };
};
