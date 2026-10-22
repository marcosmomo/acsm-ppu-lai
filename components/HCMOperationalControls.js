'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildEffectivenessRequest,
  buildHumanContributionRequest,
  abbreviateEpisodeId,
  filterEpisodesForCps,
  getEpisodeDisplayName,
  getEpisodeOptionLabel,
  readHcmResponse,
} from '../lib/hcm/operationalInterface.mjs';

const box = { border: '1px solid #dbeafe', borderRadius: 10, padding: 12, background: '#f8fafc' };
const input = { width: '100%', boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: 7, padding: 8 };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 };
const emptyMetrics = { availability: '', performance: '', quality: '', oee: '' };
const initialEvidence = {
  beforeSource: '', beforeReference: '', beforeInterval: '', beforeScenario: '', beforeClassification: 'UNKNOWN',
  beforePhysicalValidated: false, beforeEvidenceStatus: '', beforeAcquisitionReference: '',
  afterSource: '', afterReference: '', afterInterval: '', afterScenario: '', afterClassification: 'UNKNOWN',
  afterPhysicalValidated: false, afterEvidenceStatus: '', afterAcquisitionReference: '',
};
const modalBackdrop = { position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15, 23, 42, 0.58)' };
const modalPanel = { width: 'min(1120px, 96vw)', maxHeight: '90vh', overflowY: 'auto', borderRadius: 14, boxShadow: '0 24px 70px rgba(15, 23, 42, 0.35)' };
const compact = (value) => {
  if (!value) return 'Not available';
  if (typeof value === 'string') return value;
  const preferred = value.learningPattern || value.dominantLoss || value.recommendation || value.summary;
  return preferred || JSON.stringify(value);
};

function Field({ label, children }) {
  return <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 800, color: '#475569' }}>{label}{children}</label>;
}

function EpisodeIdentity({ episode }) {
  const [copied, setCopied] = useState(false);
  const copyId = async () => {
    await navigator.clipboard.writeText(episode.episodeId);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return <div style={{ display: 'grid', gap: 5, padding: 9, border: '1px solid #dbeafe', borderRadius: 8, background: '#fff' }}>
    <strong style={{ overflowWrap: 'anywhere' }}>{getEpisodeDisplayName(episode)}</strong>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: '#64748b', fontSize: 12 }}>
      <span title={episode.episodeId}>{abbreviateEpisodeId(episode.episodeId)}</span>
      <button type="button" onClick={copyId}>{copied ? 'Copied' : 'Copy ID'}</button>
    </div>
  </div>;
}

export default function HCMOperationalControls({ cpsId, onEpisodeSelected, onTraceUpdated, buttonLabel = 'Open HCM operational controls', buttonClassName, modal = false }) {
  const [open, setOpen] = useState(false);
  const [episodes, setEpisodes] = useState([]);
  const [knowledge, setKnowledge] = useState([]);
  const [episodeId, setEpisodeId] = useState('');
  const [knowledgeId, setKnowledgeId] = useState('');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [episodeDraft, setEpisodeDraft] = useState({ trigger: '', context: '', confirmReuse: false });
  const [decision, setDecision] = useState({ decidedBy: '', action: '', rationale: '', recommendation: '', expectedGain: '', confirmed: false });
  const [feedback, setFeedback] = useState({ kind: 'feedback', observedBy: '', observation: '', source: 'acsm1', intervalFrom: '', intervalTo: '', metricReferences: '' });
  const [before, setBefore] = useState(emptyMetrics);
  const [after, setAfter] = useState(emptyMetrics);
  const [evidence, setEvidence] = useState(initialEvidence);

  const selectedEpisode = useMemo(() => episodes.find((item) => item.episodeId === episodeId) || null, [episodeId, episodes]);
  const selectedKnowledge = useMemo(() => knowledge.find((item) => item.knowledgeId === knowledgeId) || null, [knowledge, knowledgeId]);
  const existingEffectiveness = Array.isArray(detail?.effectiveness) && detail.effectiveness.length > 0;
  const declaredIdentity = decision.decidedBy.trim() || feedback.observedBy.trim();

  const loadCollections = useCallback(async () => {
    const query = new URLSearchParams({ cpsId, source: 'level1', limit: '100' });
    const [episodesResponse, knowledgeResponse] = await Promise.all([
      fetch('/api/hcm/episodes?limit=100', { cache: 'no-store' }),
      fetch(`/api/hcm/knowledge?${query}`, { cache: 'no-store' }),
    ]);
    const [episodesBody, knowledgeBody] = await Promise.all([
      readHcmResponse(episodesResponse), readHcmResponse(knowledgeResponse),
    ]);
    setEpisodes(filterEpisodesForCps(episodesBody.episodes, cpsId));
    setKnowledge(Array.isArray(knowledgeBody.knowledgeItems) ? knowledgeBody.knowledgeItems : []);
  }, [cpsId]);

  const loadDetail = useCallback(async (id) => {
    if (!id) { setDetail(null); return; }
    const body = await readHcmResponse(await fetch(`/api/hcm/episode/${id}`, { cache: 'no-store' }));
    setDetail(body.episode || null);
  }, []);

  const refresh = useCallback(async (message = '') => {
    setBusy(true); setError('');
    try {
      await loadCollections();
      if (episodeId) await loadDetail(episodeId);
      if (message) setNotice(message);
      onTraceUpdated?.();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }, [episodeId, loadCollections, loadDetail, onTraceUpdated]);

  useEffect(() => { if (open) refresh(); }, [open, refresh]);

  const selectEpisode = async (id) => {
    setEpisodeId(id); setNotice(''); setError('');
    onEpisodeSelected?.(id);
    try { await loadDetail(id); } catch (cause) { setError(cause.message); }
  };

  const post = async (url, body) => readHcmResponse(await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));

  const openEpisode = async () => {
    setError(''); setNotice('');
    try {
      if (!episodeDraft.trigger.trim()) throw new Error('A real experimental trigger is required.');
      const context = JSON.parse(episodeDraft.context || '{}');
      if (!context || Array.isArray(context) || typeof context !== 'object') throw new Error('Operational context must be a JSON object.');
      if (!Object.keys(context).length) throw new Error('Real operational context is required to open an experimental episode.');
      const matching = episodes.find((item) => item.status === 'open' && item.trigger === episodeDraft.trigger.trim());
      if (matching && !episodeDraft.confirmReuse) throw new Error(`Open episode ${matching.episodeId} already has this trigger. Confirm reuse explicitly.`);
      const result = await post('/api/hcm/episode/open', {
        trigger: episodeDraft.trigger.trim(), source: 'acsm1', targetCps: cpsId,
        contextSnapshot: { ...context, cpsId },
      });
      await loadCollections();
      await selectEpisode(result.episode.episodeId);
      setNotice(result.reused ? `Episode ${result.episode.episodeId} reused after explicit confirmation.` : `Episode ${result.episode.episodeId} opened.`);
    } catch (cause) { setError(cause instanceof SyntaxError ? 'Operational context must be valid JSON.' : cause.message); }
  };

  const associate = async () => {
    try {
      if (!episodeId || !knowledgeId) throw new Error('Select both an episode and a knowledge item.');
      await post(`/api/hcm/knowledge/${knowledgeId}/associate`, { episodeId });
      await refresh(`Knowledge ${knowledgeId} is associated with ${episodeId}.`);
    } catch (cause) { setError(cause.message); }
  };

  const saveDecision = async () => {
    try {
      if (!episodeId) throw new Error('Select an episode.');
      if (!decision.confirmed) throw new Error('Explicitly confirm the human decision before saving.');
      await post('/api/hcm/decision', {
        episodeId, decisionType: 'human', decidedBy: decision.decidedBy,
        targetCps: cpsId, action: decision.action, rationale: decision.rationale,
        recommendation: decision.recommendation,
        expectedGain: decision.expectedGain === '' ? undefined : Number(decision.expectedGain),
      });
      await refresh('Human decision persisted. No PPU command was executed.');
    } catch (cause) { setError(cause.message); }
  };

  const saveFeedback = async () => {
    try {
      await post('/api/hcm/event', buildHumanContributionRequest({ episodeId, feedback }));
      await refresh(`${feedback.kind === 'human_observation' ? 'Human observation' : 'Operational feedback'} persisted without effectiveness classification.`);
    } catch (cause) { setError(cause.message); }
  };

  const useEpisodeMetrics = () => {
    const metrics = detail?.metrics || {};
    setBefore({ availability: metrics.availability ?? '', performance: metrics.performance ?? '', quality: metrics.quality ?? '', oee: metrics.oee ?? detail?.oee ?? '' });
    setEvidence((value) => ({ ...value, beforeSource: 'HCM episode opening metrics', beforeReference: detail?.episodeId ? `HCM episode ${detail.episodeId}` : '' }));
  };

  const saveEffectiveness = async () => {
    try {
      if (existingEffectiveness) throw new Error('This episode already has an effectiveness evaluation.');
      const payload = buildEffectivenessRequest({ episodeId, before, after, evidence });
      const result = await post('/api/hcm/effectiveness', payload);
      await refresh(`Effectiveness ${result.effectiveness.effectivenessId}: ${result.effectiveness.result}; OEE gain ${result.effectiveness.oeeGain}.`);
    } catch (cause) { setError(cause.message); }
  };

  if (!open) return <button type="button" onClick={() => setOpen(true)} className={buttonClassName} style={buttonClassName ? undefined : { ...input, width: 'auto', marginTop: 14, fontWeight: 900 }}>{buttonLabel}</button>;

  const metricFields = (values, setter, prefix) => ['availability', 'performance', 'quality', 'oee'].map((key) => (
    <Field key={key} label={`${prefix} ${key}`}><input style={input} type="number" min="0" max="1" step="any" value={values[key]} onChange={(event) => setter({ ...values, [key]: event.target.value })} /></Field>
  ));
  const evidenceFields = (prefix) => {
    const key = prefix.toLowerCase();
    const classification = evidence[`${key}Classification`];
    return <>
      <Field label={`${prefix} evidence classification`}><select style={input} value={classification} onChange={(event) => setEvidence({ ...evidence, [`${key}Classification`]: event.target.value })}>{['UNKNOWN','PHYSICAL','SYNTHETIC'].map((value) => <option key={value}>{value}</option>)}</select></Field>
      <Field label={`${prefix} evidence source`}><input style={input} value={evidence[`${key}Source`]} onChange={(event) => setEvidence({ ...evidence, [`${key}Source`]: event.target.value })} /></Field>
      <Field label={`${prefix} evidence reference`}><input style={input} value={evidence[`${key}Reference`]} onChange={(event) => setEvidence({ ...evidence, [`${key}Reference`]: event.target.value })} /></Field>
      <Field label={`${prefix} interval (ISO from/to)`}><input style={input} placeholder="2026-10-22T10:00:00Z/2026-10-22T10:05:00Z" value={evidence[`${key}Interval`]} onChange={(event) => setEvidence({ ...evidence, [`${key}Interval`]: event.target.value })} /></Field>
      {classification === 'SYNTHETIC' ? <Field label={`${prefix} synthetic scenario`}><input style={input} value={evidence[`${key}Scenario`]} onChange={(event) => setEvidence({ ...evidence, [`${key}Scenario`]: event.target.value })} /></Field> : null}
      {classification === 'PHYSICAL' ? <>
        <Field label={`${prefix} verification status`}><select style={input} value={evidence[`${key}EvidenceStatus`]} onChange={(event) => setEvidence({ ...evidence, [`${key}EvidenceStatus`]: event.target.value })}><option value="">Select verified contract status</option><option value="PHYSICALLY_VALIDATED">PHYSICALLY_VALIDATED</option><option value="PHYSICAL_EVIDENCE_VERIFIED">PHYSICAL_EVIDENCE_VERIFIED</option></select></Field>
        <Field label={`${prefix} acquisition record reference`}><input style={input} value={evidence[`${key}AcquisitionReference`]} onChange={(event) => setEvidence({ ...evidence, [`${key}AcquisitionReference`]: event.target.value })} /></Field>
        <label style={{ fontSize: 12 }}><input type="checkbox" checked={evidence[`${key}PhysicalValidated`]} onChange={(event) => setEvidence({ ...evidence, [`${key}PhysicalValidated`]: event.target.checked })} /> Acquisition metadata is verified by the physical-evidence contract</label>
      </> : null}
    </>;
  };

  const workflow = <div style={{ ...box, marginTop: modal ? 0 : 14, display: 'grid', gap: 12 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>Controlled HCM episode workflow — {cpsId}</strong><button type="button" onClick={() => setOpen(false)}>Close</button></div>
    <div style={{ color: '#92400e', fontSize: 12 }}>Records HCM evidence only. It never executes a CPS or PPU command. IDs entered in this form are declared identities, not authenticated identities.</div>
    {declaredIdentity ? <div role="status" style={{ color: '#1d4ed8', fontSize: 12, fontWeight: 900 }}>Identity attribution: DECLARED — {declaredIdentity}. This identity is not authenticated.</div> : null}
    {error ? <div role="alert" style={{ color: '#991b1b' }}>{error}</div> : null}{notice ? <div role="status" style={{ color: '#166534' }}>{notice}</div> : null}
    {!busy && !episodes.length ? <div style={{ color: '#92400e', fontSize: 12 }}>No HCM episodes are available for {cpsId}. Historical consultation does not require live Node-RED data.</div> : null}
    {!busy && episodes.length && !episodes.some((item) => item.status === 'open') ? <div style={{ color: '#475569', fontSize: 12 }}>No open HCM episode exists for {cpsId}. Closed historical episodes remain available for consultation.</div> : null}
    <section style={box}><h4>1. Explicit episode</h4><div style={grid}>
      <Field label="Existing CPS-LAI-01 episode"><select style={{ ...input, minWidth: 320 }} value={episodeId} onChange={(event) => selectEpisode(event.target.value)}><option value="">Select explicitly…</option>{episodes.map((item) => <option key={item.episodeId} value={item.episodeId}>{getEpisodeOptionLabel(item)}</option>)}</select></Field>
      <Field label="New experimental trigger"><input style={input} value={episodeDraft.trigger} onChange={(e) => setEpisodeDraft({ ...episodeDraft, trigger: e.target.value })} /></Field>
      <Field label="Real operational context (JSON)"><textarea style={input} rows={3} value={episodeDraft.context} onChange={(e) => setEpisodeDraft({ ...episodeDraft, context: e.target.value })} /></Field>
    </div><label><input type="checkbox" checked={episodeDraft.confirmReuse} onChange={(e) => setEpisodeDraft({ ...episodeDraft, confirmReuse: e.target.checked })} /> Confirm reuse if an open episode has the same trigger</label> <button type="button" onClick={openEpisode}>Open episode</button>
    {selectedEpisode ? <><EpisodeIdentity episode={selectedEpisode} /><pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify({ episodeId: selectedEpisode.episodeId, targetCps: selectedEpisode.targetCps, trigger: selectedEpisode.trigger, status: selectedEpisode.status, startedAt: selectedEpisode.startedAt, contextSnapshot: selectedEpisode.contextSnapshot }, null, 2)}</pre></> : null}</section>
    <section style={box}><h4>2. Explicit Level 1 knowledge</h4><Field label="Knowledge"><select style={input} value={knowledgeId} onChange={(e) => setKnowledgeId(e.target.value)}><option value="">Select explicitly…</option>{knowledge.map((item) => <option key={item.knowledgeId} value={item.knowledgeId}>{item.knowledgeId} | {item.timestamp} | {item.episodeId ? `linked ${item.episodeId}` : 'unassociated'}</option>)}</select></Field>
    {selectedKnowledge ? <div style={{ margin: '8px 0' }}>Learning: {compact(selectedKnowledge.originalKnowledge?.learning)}<br />Reasoning: {compact(selectedKnowledge.originalKnowledge?.reasoning)}<br />Recommendation: {compact(selectedKnowledge.originalKnowledge?.recommendation || selectedKnowledge.originalKnowledge?.reasoning?.recommendation)}</div> : null}<button type="button" onClick={associate}>Associate selected knowledge</button></section>
    <section style={box}><h4>3. Human decision</h4><div style={grid}>{[['Operator ID','decidedBy'],['Chosen action','action'],['Rationale','rationale'],['Recommendation considered','recommendation'],['Expected gain (optional)','expectedGain']].map(([label,key]) => <Field key={key} label={label}><input style={input} type={key === 'expectedGain' ? 'number' : 'text'} step="any" value={decision[key]} onChange={(e) => setDecision({ ...decision, [key]: e.target.value, confirmed: false })} /></Field>)}</div><label><input type="checkbox" checked={decision.confirmed} onChange={(e) => setDecision({ ...decision, confirmed: e.target.checked })} /> I confirm this human decision and understand that it executes no PPU command.</label> <button type="button" onClick={saveDecision}>Persist decision</button></section>
    <section style={box}><h4>4. Human observation / feedback</h4><div style={grid}><Field label="Contribution type"><select style={input} value={feedback.kind} onChange={(e) => setFeedback({ ...feedback, kind: e.target.value })}><option value="feedback">Feedback</option><option value="human_observation">Human observation</option></select></Field><Field label="Observer ID (declared)"><input style={input} value={feedback.observedBy} onChange={(e) => setFeedback({ ...feedback, observedBy: e.target.value })} /></Field><Field label="Observation"><textarea style={input} value={feedback.observation} onChange={(e) => setFeedback({ ...feedback, observation: e.target.value })} /></Field><Field label="Source"><select style={input} value={feedback.source} onChange={(e) => setFeedback({ ...feedback, source: e.target.value })}>{['acsm1','cps','system','node-red'].map((value) => <option key={value}>{value}</option>)}</select></Field><Field label="Observed from"><input style={input} type="datetime-local" value={feedback.intervalFrom} onChange={(e) => setFeedback({ ...feedback, intervalFrom: e.target.value })} /></Field><Field label="Observed to"><input style={input} type="datetime-local" value={feedback.intervalTo} onChange={(e) => setFeedback({ ...feedback, intervalTo: e.target.value })} /></Field><Field label="Post-metric references"><textarea style={input} value={feedback.metricReferences} onChange={(e) => setFeedback({ ...feedback, metricReferences: e.target.value })} /></Field></div><button type="button" onClick={saveFeedback}>Persist human contribution</button></section>
    <section style={box}><h4>5. Effectiveness review</h4><div style={{ color: '#475569', fontSize: 12, marginBottom: 8 }}>Enter absolute values between 0 and 1 (e.g., 0.65 = 65%). After values are absolute measurements, not variations. Generic evidence labels are rejected.</div><button type="button" onClick={useEpisodeMetrics}>Use selected episode opening metrics as before evidence</button><div style={grid}>{metricFields(before, setBefore, 'Before')}{metricFields(after, setAfter, 'After')}{evidenceFields('Before')}{evidenceFields('After')}</div><button type="button" disabled={existingEffectiveness || busy} onClick={saveEffectiveness}>{existingEffectiveness ? 'Effectiveness already recorded' : 'Evaluate and close episode'}</button></section>
    {detail ? <section style={box}><h4>Selected episode trace</h4><pre style={{ whiteSpace: 'pre-wrap', maxHeight: 360, overflow: 'auto' }}>{JSON.stringify({ knowledgeItems: detail.knowledgeItems, decisions: detail.decisions, humanObservations: detail.events?.filter((event) => event.eventType === 'human_observation'), feedback: detail.chain?.feedback, effectiveness: detail.effectiveness }, null, 2)}</pre></section> : null}
  </div>;

  if (!modal) return workflow;
  return <div role="dialog" aria-modal="true" aria-label={`HCM / Human Decision — ${cpsId}`} style={modalBackdrop}>
    <div style={modalPanel}>{workflow}</div>
  </div>;
}
