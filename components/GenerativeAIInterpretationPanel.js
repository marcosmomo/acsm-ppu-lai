'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import AIAnalysisPanel from './AIAnalysisPanel';
import { buildInterpretationSignature } from '../lib/ai/interpretationRequest.mjs';

function LoadingPanel({ title }) {
  return (
    <section
      style={{
        border: '1px solid #dbeafe',
        borderRadius: 8,
        padding: 18,
        background: '#f8fafc',
        color: '#475569',
      }}
    >
      <div style={{ fontWeight: 900, color: '#0f172a' }}>{title}</div>
      <div style={{ marginTop: 8, lineHeight: 1.6 }}>
        Generating natural-language interpretation from the current knowledge package...
      </div>
    </section>
  );
}

function ErrorPanel({ title, message, onRetry }) {
  return (
    <section
      style={{
        border: '1px solid #fecaca',
        borderRadius: 8,
        padding: 18,
        background: '#fef2f2',
        color: '#991b1b',
      }}
    >
      <div style={{ fontWeight: 900 }}>{title}</div>
      <div style={{ marginTop: 8, lineHeight: 1.6 }}>
        Generative interpretation is unavailable. Existing analytics remain unchanged.
      </div>
      {message ? <div style={{ marginTop: 6, fontSize: 13 }}>{message}</div> : null}
      <button type="button" onClick={onRetry} style={{ marginTop: 12 }}>Try again</button>
    </section>
  );
}

export default function GenerativeAIInterpretationPanel({
  level,
  contextType,
  knowledgePackage,
  language = 'en',
  outputType = 'summary',
  title = 'Generative AI interpretation',
}) {
  const [analysis, setAnalysis] = useState(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [retrySequence, setRetrySequence] = useState(0);
  const lastSignatureRef = useRef('');
  const requestSequenceRef = useRef(0);
  const requestBodyRef = useRef(null);
  requestBodyRef.current = { level, contextType, knowledgePackage, language, outputType };

  const requestSignature = useMemo(() => {
    return buildInterpretationSignature({ level, contextType, language, outputType, knowledgePackage });
  }, [contextType, knowledgePackage, language, level, outputType]);

  useEffect(() => {
    if (!requestSignature) {
      setAnalysis(null);
      setStatus('idle');
      setError('');
      lastSignatureRef.current = '';
      return undefined;
    }

    const effectiveSignature = `${requestSignature}:${retrySequence}`;
    if (lastSignatureRef.current === effectiveSignature) return undefined;
    lastSignatureRef.current = effectiveSignature;

    const controller = new AbortController();
    const requestSequence = ++requestSequenceRef.current;
    setStatus('loading');
    setError('');

    const run = async () => {
      try {
        const response = await fetch('/api/ai/describe-level', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBodyRef.current),
          cache: 'no-store',
          signal: controller.signal,
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload) {
          throw new Error(payload?.error || 'Generative interpretation request failed.');
        }

        if (requestSequence !== requestSequenceRef.current) return;
        setAnalysis(payload);
        setStatus('ready');
      } catch (err) {
        if (err?.name === 'AbortError' || requestSequence !== requestSequenceRef.current) return;
        setError(err?.message || 'Generative interpretation request failed.');
        setStatus('error');
      }
    };

    run();

    return () => {
      controller.abort();
    };
  }, [requestSignature, retrySequence]);

  if (!requestSignature) {
    return (
      <AIAnalysisPanel
        analysis={null}
        mode="full"
        source="fallback"
        title={title}
      />
    );
  }

  if (status === 'loading' && !analysis) {
    return <LoadingPanel title={title} />;
  }

  if (status === 'error' && !analysis) {
    return <ErrorPanel title={title} message={error} onRetry={() => setRetrySequence((value) => value + 1)} />;
  }

  return <div>
    {status === 'loading' ? <div style={{ marginBottom: 8, color: '#64748b' }}>Updating interpretation; showing the previous valid result.</div> : null}
    {status === 'error' ? <ErrorPanel title={title} message={`${error} Previous valid interpretation retained.`} onRetry={() => setRetrySequence((value) => value + 1)} /> : null}
    <AIAnalysisPanel
      analysis={analysis}
      mode="full"
      source={analysis?.fallback ? 'fallback' : 'live'}
      timestamp={analysis?.generatedAt || analysis?.timestamp}
      title={status === 'ready' ? title : `${title} (previous result)`}
    />
  </div>;
}
