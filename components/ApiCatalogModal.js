'use client';

import React, { useCallback, useEffect, useState } from 'react';
import DataResourcePublicationPanel from './DataResourcePublicationPanel';
import ConsumerRegistrationPanel from './ConsumerRegistrationPanel';
import ExternalConsumerRegistrationPanel from './ExternalConsumerRegistrationPanel';
import FederationManagementPanel from './FederationManagementPanel';

export default function ApiCatalogModal({ open, onClose }) {
  const [selectedService, setSelectedService] = useState('');
  const [inspection, setInspection] = useState({
    state: 'idle', data: null, httpStatus: null, error: null,
  });
  const [copyFeedback, setCopyFeedback] = useState('');
  const [dataSpaceView, setDataSpaceView] = useState('data-publication');

  const loadCatalog = useCallback(async () => {
    setInspection((current) => ({ ...current, state: 'loading', error: null }));
    setCopyFeedback('');
    try {
      const response = await fetch('/api/acsm', { method: 'GET', cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw Object.assign(new Error(data?.error || `HTTP ${response.status}`), {
          httpStatus: response.status,
        });
      }
      setInspection({ state: 'success', data, httpStatus: response.status, error: null });
    } catch (error) {
      setInspection({
        state: 'error', data: null, httpStatus: error?.httpStatus ?? null,
        error: error?.message || 'Unknown error',
      });
    }
  }, []);

  useEffect(() => {
    if (open && selectedService === 'system-apis') loadCatalog();
  }, [open, selectedService, loadCatalog]);

  const copyJson = async () => {
    if (!inspection.data || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(inspection.data, null, 2));
      setCopyFeedback('Copied');
    } catch {
      setCopyFeedback('Copy failed');
    }
  };

  if (!open) return null;

  const facades = Array.isArray(inspection.data?.availableFacades)
    ? inspection.data.availableFacades
    : [];
  const operations = Object.entries(inspection.data?.lifecycleOperations || {});

  return (
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      <div
        className={`modal play-api-modal api-catalog-modal acsm-services-modal${selectedService ? ' is-service-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="acsm-services-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cps-services-header">
          <div className="cps-services-title-group">
            <span className="play-cps-eyebrow">ACSM-PPU-LAI</span>
            <h3 id="acsm-services-title" className="details-modal-title">ACSM Services</h3>
            <p>{selectedService ? 'System service details and controls.' : 'Select a system service to inspect its dedicated workspace.'}</p>
          </div>
          {selectedService ? <button type="button" className="modal-cancel-btn" onClick={() => setSelectedService('')}>Back to Services</button> : null}
        </div>

        {!selectedService ? <div className="cps-services-grid acsm-services-grid" aria-label="ACSM service catalog">
          <article className="cps-service-card">
            <div className="cps-service-card-heading"><div><span>System integration</span><h4>System APIs</h4></div><span className="cps-service-status is-available">Available</span></div>
            <p>Inspect the existing ACSM API catalog and its read-only facades.</p>
            <div className="cps-service-source">Source: ACSM API Catalog</div>
            <button type="button" className="desc-btn" onClick={() => setSelectedService('system-apis')}>Open service</button>
          </article>
          <article className="cps-service-card">
            <div className="cps-service-card-heading"><div><span>Interoperability</span><h4>Data Space</h4></div><span className="cps-service-status is-available">Available</span></div>
            <p>Publish selected resources through the official provider-level resources[] flow.</p>
            <div className="cps-service-source">Source: Federated Data Space API</div>
            <button type="button" className="desc-btn" onClick={() => { setDataSpaceView('data-publication'); setSelectedService('data-space'); }}>Open service</button>
          </article>
        </div> : null}

        {selectedService ? <section className="cps-service-detail acsm-service-view" aria-live="polite">
        <div className="cps-service-detail-header">
          <div><span>Available</span><h4>{selectedService === 'system-apis' ? 'System APIs — ACSM-PPU-LAI' : 'Data Space — ACSM-PPU-LAI'}</h4></div>
        </div>
        {selectedService === 'system-apis' ? <>
        <div className="play-api-meta">
          <div><strong>Endpoint:</strong> <code>GET /api/acsm</code></div>
          <div>
            <strong>Status:</strong>{' '}
            {inspection.httpStatus
              ? `${inspection.httpStatus}${inspection.httpStatus === 200 ? ' OK' : ''}`
              : '—'}
          </div>
          <div><strong>Last update:</strong> {inspection.data?.timestamp || '—'}</div>
          <div><strong>Source:</strong> ACSM API Catalog</div>
        </div>

        {inspection.state === 'loading' ? (
          <div className="play-api-message" role="status">Loading API Catalog...</div>
        ) : null}
        {inspection.state === 'error' ? (
          <div className="play-api-error" role="alert">
            <strong>Unable to load GET /api/acsm</strong>
            <span>
              {inspection.httpStatus ? `HTTP ${inspection.httpStatus}: ` : ''}
              {inspection.error}
            </span>
          </div>
        ) : null}

        {inspection.state === 'success' ? (
          <div className="api-catalog-content">
            <section className="api-catalog-section" aria-labelledby="available-facades-title">
              <h4 id="available-facades-title">Available Facades</h4>
              <div className="api-catalog-facades">
                {facades.map((facade) => (
                  <article className="api-catalog-card" key={facade.endpoint}>
                    <strong>{facade.name}</strong>
                    <code>{facade.method} {facade.endpoint}</code>
                    <span>{facade.readOnly ? 'Read-only' : 'Write enabled'}</span>
                    <span>{String(facade.type || '').replaceAll('-', ' ')}</span>
                    <p>{facade.description}</p>
                  </article>
                ))}
              </div>
            </section>

            <section className="api-catalog-section" aria-labelledby="without-facade-title">
              <h4 id="without-facade-title">No Dedicated Facade</h4>
              <div className="api-catalog-operations">
                {operations.map(([operation, descriptor]) => (
                  <div className="api-catalog-operation" key={operation}>
                    <strong>{operation}</strong>
                    <span>{descriptor.reason}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="api-catalog-raw" aria-labelledby="api-catalog-raw-title">
              <h4 id="api-catalog-raw-title">Raw JSON</h4>
              <pre className="play-api-json">{JSON.stringify(inspection.data, null, 2)}</pre>
            </section>
          </div>
        ) : null}

        </> : <>
          <div className="data-space-view-tabs" role="navigation" aria-label="Data Space management">
            <button type="button" className={dataSpaceView === 'consumer-registration' ? 'desc-btn' : 'modal-cancel-btn'} onClick={() => setDataSpaceView('consumer-registration')}>Register ACSM as Consumer</button>
            <button type="button" className={dataSpaceView === 'external-consumer-registration' ? 'desc-btn' : 'modal-cancel-btn'} onClick={() => setDataSpaceView('external-consumer-registration')}>Register External Consumer</button>
            <button type="button" className={dataSpaceView === 'data-publication' ? 'desc-btn' : 'modal-cancel-btn'} onClick={() => setDataSpaceView('data-publication')}>Data Publication — Official resources[] flow</button>
            <button type="button" className={dataSpaceView === 'federation-management' ? 'desc-btn' : 'modal-cancel-btn'} onClick={() => setDataSpaceView('federation-management')}>Federation Management</button>
          </div>
          {dataSpaceView === 'consumer-registration' ? <ConsumerRegistrationPanel /> : dataSpaceView === 'external-consumer-registration' ? <ExternalConsumerRegistrationPanel /> : dataSpaceView === 'federation-management' ? <FederationManagementPanel /> : <DataResourcePublicationPanel />}
        </>}
        </section> : null}

        <div className="modal-footer play-api-modal-footer">
          {copyFeedback ? <span className="play-api-copy-feedback">{copyFeedback}</span> : null}
          {selectedService === 'system-apis' ? <><button
            className="play-dashboard-btn"
            onClick={loadCatalog}
            disabled={inspection.state === 'loading'}
          >
            Refresh
          </button>
          <button
            className="play-dashboard-btn"
            onClick={copyJson}
            disabled={inspection.state !== 'success' || !inspection.data}
          >
            Copy JSON
          </button></> : null}
          {selectedService ? <button className="modal-cancel-btn" onClick={() => setSelectedService('')}>Back</button> : null}
          <button className="modal-cancel-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
