'use client';

import React from 'react';
import officialProjection from '../docs/experiments/int-evo-7-cpslai1-official-aas-projection.json' with { type: 'json' };
import {
  buildAasFunctionalCardPresentation,
  buildAasFunctionalCardPresentationFromCycleQuery,
  buildFunctionalChangesPresentation,
} from '../lib/evolution/aasFunctionalCardPresentation.mjs';

const documentProjection = {
  ...officialProjection.document,
  verifiedContentHash: officialProjection.verification?.catalogContentHash,
};

const formatCpsTitle = (value) => {
  const match = String(value || '').trim().toLowerCase().match(/^cpslai(\d+)$/);
  return match ? `CPS-LAI-${match[1].padStart(2, '0')}` : String(value || 'CPS unavailable');
};

const attributeValue = (attribute) => String(attribute?.value ?? '—');

export default function AasFunctionalCapabilitiesPreview({
  cpsId,
  binding = null,
  cycleReadModel = null,
  evolutionCycleProjection = null,
  documentProjectionOverride = null,
  documentEvolution = null,
  experimentalDocument = false,
  onEvolutionObservationSelect = null,
}) {
  const selectedDocument = documentProjectionOverride || documentProjection;
  const presentation = evolutionCycleProjection
    ? buildAasFunctionalCardPresentationFromCycleQuery({ cpsId, projection: evolutionCycleProjection })
    : buildAasFunctionalCardPresentation({ cpsId, document: selectedDocument, binding, cycleReadModel });
  const preview = presentation.aas;
  const evolutionAvailable = presentation.state === 'BOUND' &&
    !['NOT_AVAILABLE', 'EVOLUTION_NOT_PROCESSED', 'UNAVAILABLE', 'CONFLICT']
      .includes(presentation.evolution?.status);
  const selectedEvolution = evolutionCycleProjection?.evolution || presentation.evolution;
  const functionalChanges = evolutionAvailable || (experimentalDocument && presentation.state === 'DOCUMENT_PREVIEW')
    ? buildFunctionalChangesPresentation(documentEvolution || selectedEvolution)
    : null;
  const baselineState = functionalChanges?.status || selectedEvolution?.status || 'NOT_AVAILABLE';
  const observations = Array.isArray(selectedEvolution?.observations) ? selectedEvolution.observations : [];
  const observationLabel = (observation) => {
    const ref = observation?.aasReference || {};
    const revision = ref.revision ? `.${ref.revision}` : '';
    const changeTypes = [...new Set((observation?.differences || []).map((item) => item.type))].join(' / ');
    return [ref.version ? `AAS ${ref.version}${revision}` : 'AAS revision unavailable',
      observation?.observationType || 'PLUG', observation?.status || 'STATUS UNAVAILABLE', changeTypes].filter(Boolean).join(' · ');
  };
  const titleCpsId = preview?.cpsId || presentation.cpsId || cpsId;

  return (
    <section className="aas-functional-preview" aria-labelledby="aas-functional-preview-title">
      <div className="aas-functional-preview-header">
        <h5 id="aas-functional-preview-title">
          AAS Functional Capabilities — {formatCpsTitle(titleCpsId)}
        </h5>
      </div>

      {presentation.state === 'CONFLICT' || presentation.state === 'UNAVAILABLE' ? (
        selectedEvolution?.status === 'FAILED' ? (
          <div className="aas-functional-preview-empty" role="status">
            <strong>FAILED</strong><p>Evolution processing failed; no functional comparison is available.</p>
            {selectedEvolution.failure?.code ? <code>{selectedEvolution.failure.code}</code> : null}
          </div>
        ) : (
        <p className="aas-functional-preview-empty">AAS configuration unavailable</p>
        )
      ) : null}

      {preview ? <>
        <dl className="aas-functional-preview-identity">
          <dt>CPS</dt><dd>{preview.cpsId}</dd>
          <dt>AAS version</dt><dd>{preview.version || 'Not declared'}</dd>
          <dt>AAS ID</dt><dd>{preview.aasId}</dd>
          <dt>Asset ID</dt><dd>{preview.assetId}</dd>
          <dt>Source</dt><dd>{preview.sourceType} · {preview.sourceId}</dd>
          <dt>Evidence</dt><dd>{preview.evidenceLevel}</dd>
          <dt>PPU cycle</dt><dd>{presentation.binding?.plugCycleId || 'Not correlated'}</dd>
          <dt>Profile</dt><dd>{presentation.binding?.profileId || 'Not correlated'}</dd>
          <dt>Total</dt><dd>{preview.capabilities.length} capabilities</dd>
        </dl>
        <details className="aas-functional-preview-hash"><summary>AAS SHA-256</summary><code>{preview.contentHash}</code></details>

        <h6 className="aas-functional-preview-section-title">Functional Capabilities</h6>
        <div className="aas-functional-preview-capabilities">
          {preview.capabilities.map((capability) => (
            <article key={capability.identity} className="aas-functional-preview-capability">
              <h6>{capability.name}</h6>
              <code>{capability.identity}</code>
              <ul>{Object.entries(capability.attributes || {}).map(([name, attribute]) => (
                <li key={name}><span>{name}</span><strong>{attributeValue(attribute)}</strong></li>
              ))}</ul>
            </article>
          ))}
        </div>

        <section className="aas-functional-preview-services">
          <h6>Declared services ({preview.services.length})</h6>
          <div>{preview.services.map((service) => <span key={service.identity}>{service.name}</span>)}</div>
        </section>

        <section className="aas-functional-preview-baseline">
          <h6>Evolution state</h6>
          <strong>{baselineState}</strong>
        </section>
        {observations.length ? (
          <section className="aas-evolution-history" aria-label="Persisted Evolution observations for this PPU cycle">
            <div className="aas-evolution-history-heading"><h6>Cycle observation history</h6><span>{observations.length} persisted</span></div>
            {observations.map((observation) => (
              <button
                type="button"
                className="aas-evolution-history-item"
                key={observation.evolutionEventId}
                aria-pressed={observation.evolutionEventId === selectedEvolution?.evolutionEventId}
                onClick={() => onEvolutionObservationSelect?.(observation.evolutionEventId)}
                disabled={!onEvolutionObservationSelect}
              >
                <span>{observationLabel(observation)}</span>
                <code>{observation.evolutionEventId}</code>
              </button>
            ))}
          </section>
        ) : null}
        {selectedEvolution?.evolutionEventId ? (
          <dl className="aas-evolution-provenance">
            <dt>Observation</dt><dd><code>{selectedEvolution.evolutionEventId}</code></dd>
            <dt>Event type</dt><dd>{selectedEvolution.observationType || 'PLUG'}</dd>
            <dt>Originating Plug event</dt><dd><code>{selectedEvolution.originatingPlugEventId || presentation.binding?.plugEventId || 'Not recorded'}</code></dd>
            <dt>Trigger event</dt><dd><code>{selectedEvolution.triggerEventId || 'Not applicable / not recorded'}</code></dd>
            <dt>Observation order</dt><dd>{Number.isSafeInteger(selectedEvolution.observationSequence) ? selectedEvolution.observationSequence : 'Not recorded'}</dd>
            <dt>Document hash</dt><dd><code>{selectedEvolution.aasReference?.contentHash || preview?.contentHash || 'Not recorded'}</code></dd>
            <dt>AAS reference</dt><dd><code>{selectedEvolution.aasReference?.referenceId || 'Not recorded'}</code></dd>
            <dt>Source</dt><dd>{selectedEvolution.aasReference?.sourceId || 'Not recorded'} · {selectedEvolution.aasReference?.sourceType || 'Source type not recorded'}</dd>
            <dt>Evidence boundary</dt><dd>Declared AAS content; not physical execution evidence.</dd>
          </dl>
        ) : null}
        {functionalChanges ? (
          <section className="aas-functional-changes" aria-labelledby="aas-functional-changes-title">
            <div className="aas-functional-changes-header"><h6 id="aas-functional-changes-title">Functional differences</h6><strong>{functionalChanges.status}</strong></div>
            {functionalChanges.message ? <p>{functionalChanges.message}</p> : null}
            {functionalChanges.differences.map((difference, index) => (
              <article key={`${difference.type}-${difference.identity || index}`} className={`is-${difference.type.toLowerCase()}`}>
                <header><span>{difference.type}</span><strong>{difference.name}</strong><small>{difference.kind}</small></header>
                {difference.attributes.map((attribute) => <dl key={attribute.name}><dt>{attribute.name}</dt><dd><span>Before: {String(attribute.before ?? '—')}</span><span>Current: {String(attribute.current ?? '—')}</span></dd></dl>)}
              </article>
            ))}
          </section>
        ) : null}
      </> : null}
    </section>
  );
}
