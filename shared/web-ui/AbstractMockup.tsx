'use client';

import React from 'react';
import { CheckCircleIcon, DustbinIcon, MapPinIcon, StarIcon } from './Icons.tsx';

export function AbstractMockup({
  reportsCount,
  cleanupsCount,
}: {
  reportsCount: number;
  cleanupsCount: number;
}) {
  const verificationRate = reportsCount > 0
    ? Math.round((cleanupsCount / reportsCount) * 100)
    : 0;

  return (
    <div
      style={{
        border: '1px solid rgba(23,30,25,0.12)',
        borderRadius: 18,
        overflow: 'hidden',
        background: '#ffffff',
        boxShadow: '0 28px 60px rgba(0,0,0,0.35)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 18px',
          background: '#f8f9fa',
          borderBottom: '1px solid rgba(23,30,25,0.1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 0 4px rgba(34,197,94,0.12)' }} />
          <span className="cs-mono" style={{ fontSize: '0.76rem', color: 'rgba(23,30,25,0.65)', fontWeight: 700 }}>
            CLEANSPOT LIVE STATUS
          </span>
        </div>
        <span className="cs-badge cs-badge-yellow">LIVE</span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '155px 1fr',
          minHeight: 290,
        }}
      >
        <aside
          style={{
            borderRight: '1px solid rgba(23,30,25,0.08)',
            padding: 16,
            background: '#f8f9fa',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="cs-display" style={{ fontSize: '1.05rem' }}>TODAY</div>
          {[
            { label: 'Reports', val: reportsCount, icon: <DustbinIcon size={14} /> },
            { label: 'Verified', val: cleanupsCount, icon: <CheckCircleIcon size={14} /> },
            { label: 'Impact', val: `${verificationRate}%`, icon: <StarIcon size={14} /> },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                background: '#ffffff',
                border: '1px solid rgba(23,30,25,0.08)',
                borderRadius: 10,
                padding: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'rgba(23,30,25,0.62)', fontSize: '0.72rem', fontWeight: 700 }}>
                {item.icon} {item.label}
              </span>
              <span className="cs-mono" style={{ fontSize: '1.15rem', fontWeight: 900 }}>{item.val}</span>
            </div>
          ))}
        </aside>

        <div
          className="cs-grid-bg"
          style={{
            position: 'relative',
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              background: '#ffffff',
              border: '1px solid rgba(23,30,25,0.12)',
              borderRadius: 16,
              padding: 18,
              boxShadow: '0 18px 36px rgba(23,30,25,0.09)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 12 }}>
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: '#ffe17c',
                  border: '1px solid #171e19',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MapPinIcon size={20} color="#171e19" />
              </span>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>Report waste nearby</div>
                <div style={{ fontSize: '0.74rem', color: 'rgba(23,30,25,0.62)' }}>Add a photo and drop an accurate map pin</div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span className="cs-mono" style={{ fontSize: '0.72rem', color: 'rgba(23,30,25,0.58)' }}>VERIFICATION RATE</span>
              <strong className="cs-mono" style={{ color: '#171e19' }}>{verificationRate}%</strong>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: '#eef1ef', overflow: 'hidden', marginTop: 8 }}>
              <div style={{ width: `${verificationRate}%`, height: '100%', background: '#171e19', transition: 'width 300ms ease' }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ background: '#171e19', color: '#ffffff', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ color: '#ffe17c', fontSize: '0.72rem', fontWeight: 800 }}>NEXT STEP</div>
              <div style={{ fontSize: '0.82rem', marginTop: 4 }}>Submit a waste report</div>
            </div>
            <div style={{ background: '#ffffff', border: '1px solid rgba(23,30,25,0.12)', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ color: 'rgba(23,30,25,0.58)', fontSize: '0.72rem', fontWeight: 800 }}>COMMUNITY</div>
              <div style={{ fontSize: '0.82rem', marginTop: 4 }}>Join a local cleanup</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
