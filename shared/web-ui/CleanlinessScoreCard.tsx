'use client';

import React from 'react';
import type { CleanlinessScore } from '../types/domain.ts';
import { SparklesIcon } from './Icons.tsx';

export function CleanlinessScoreCard({
  score,
  title = 'City Cleanliness Score',
}: {
  score: CleanlinessScore | null;
  title?: string;
}) {
  if (!score) {
    return (
      <div className="cs-card">
        <h3 className="cs-card-title">{title}</h3>
        <p className="cs-card-subtitle">Loading live cleanliness telemetry...</p>
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, score.score));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;
  const toneColor = pct >= 75 ? '#1D7A57' : pct >= 50 ? '#D98218' : '#D94826';
  const b = score.formulaBreakdown;

  return (
    <div className="cs-card">
      <div className="cs-card-header">
        <div>
          <h3 className="cs-card-title">{title}</h3>
          <p className="cs-card-subtitle">{score.scopeLabel} · Explainable formula</p>
        </div>
        <span className="cs-badge cs-badge-green">
          <SparklesIcon size={13} /> Transparent Score
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: 112, height: 112, flex: 'none' }}>
          <svg width="112" height="112" viewBox="0 0 112 112" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx="56" cy="56" r={radius} fill="none" stroke="#E5EEE9" strokeWidth="10" />
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke={toneColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <strong style={{ fontSize: '1.55rem', lineHeight: 1, color: '#0B241B' }}>
              {Math.round(score.score)}
            </strong>
            <span style={{ fontSize: '0.72rem', color: '#6C8076', marginTop: 2 }}>/ 100</span>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 200, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div style={{ background: '#F6F8F6', padding: '8px 10px', borderRadius: 8 }}>
            <div style={{ fontSize: '0.72rem', color: '#6C8076' }}>Baseline</div>
            <strong style={{ fontSize: '0.95rem' }}>{b.baseScore}</strong>
          </div>
          <div style={{ background: '#FDF0EF', padding: '8px 10px', borderRadius: 8 }}>
            <div style={{ fontSize: '0.72rem', color: '#8C1627' }}>Unresolved Penalty</div>
            <strong style={{ fontSize: '0.95rem', color: '#A8182E' }}>-{b.unresolvedPenalty}</strong>
          </div>
          <div style={{ background: '#FFF7E8', padding: '8px 10px', borderRadius: 8 }}>
            <div style={{ fontSize: '0.72rem', color: '#824D09' }}>Severity & Recurrence</div>
            <strong style={{ fontSize: '0.95rem', color: '#B57414' }}>
              -{(b.severityPenalty + b.recurrencePenalty + b.reopenedPenalty).toFixed(1)}
            </strong>
          </div>
          <div style={{ background: '#EEF9F3', padding: '8px 10px', borderRadius: 8 }}>
            <div style={{ fontSize: '0.72rem', color: '#144533' }}>Speed & Action Bonus</div>
            <strong style={{ fontSize: '0.95rem', color: '#1D7A57' }}>
              +{(b.resolutionSpeedBonus + b.participationBonus).toFixed(1)}
            </strong>
          </div>
        </div>
      </div>

      <p style={{ margin: '12px 0 0', fontSize: '0.8rem', color: '#455A50', lineHeight: 1.45 }}>
        {b.explanation}
      </p>
    </div>
  );
}
