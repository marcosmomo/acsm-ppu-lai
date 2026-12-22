'use client';

import React from 'react';
import { HumanReviewExperiment } from '../../../components/CpsLai1PhysicalAnalytics';

export default function HumanReviewExperimentPage() {
  return <main style={{ minHeight: '100vh', padding: 28, background: '#f8fafc' }}>
    <div style={{ maxWidth: 1180, margin: '0 auto', display: 'grid', gap: 16 }}>
      <header>
        <span style={{ color: '#6d28d9', fontSize: 12, fontWeight: 900, letterSpacing: '.08em' }}>ACSM-PPU-LAI EXPERIMENT</span>
        <h1 style={{ margin: '6px 0', color: '#0f172a' }}>Human-in-the-loop v1</h1>
        <p style={{ margin: 0, color: '#475569' }}>Read-only cognitive recommendations with isolated experimental Human Review. No operational action is authorized or executed.</p>
      </header>
      <HumanReviewExperiment />
    </div>
  </main>;
}
