'use client';

import React from 'react';
import type { NotificationItem, Profile } from '../../../../shared/types/domain.ts';
import { formatRelativeTime, ROLE_LABELS } from '../../../../shared/web-ui/client-helpers.ts';
import { LockIcon } from '../../../../shared/web-ui/Icons.tsx';

export function OperationsTab({
  profile,
  notifications,
  onOpenAdminLogin,
  onOpenUserLogin,
}: {
  profile: Profile | null;
  notifications: NotificationItem[];
  onOpenAdminLogin: () => void;
  onOpenUserLogin: () => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="cs-card-dark" style={{ border: '2px solid #ffe17c' }}>
        <div className="cs-card-header" style={{ marginBottom: 12 }}>
          <div>
            <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 8 }}>
              <LockIcon size={12} /> Separated Role Portals
            </span>
            <h2 className="cs-display" style={{ margin: 0, fontSize: '2.1rem', color: '#ffffff' }}>
              STAKEHOLDER & ADMIN PORTALS
            </h2>
            <p style={{ margin: '6px 0 0', color: '#b7c6c2', fontSize: '0.9rem' }}>
              Admin verification and user operations are strictly separated with dedicated authentication gates.
            </p>
          </div>
          {profile && <span className="cs-badge cs-badge-yellow">{ROLE_LABELS[profile.primaryRole]}</span>}
        </div>

        <div className="cs-grid-4">
          {[
            { name: 'Admin Command', port: 3000, desc: 'Dedicated login (team service) · Verification queue, catalog & audit logs', isAdmin: true },
            { name: 'NGO Portal', port: 3001, desc: 'Safe volunteer cleanup claims & scheduled drives', isAdmin: false },
            { name: 'Authority Portal', port: 3002, desc: 'Hazardous bio-medical & municipal escalation dispatch', isAdmin: false },
            { name: 'Sponsor Portal', port: 3003, desc: 'Read-only CSR environmental impact & CSV exports', isAdmin: false },
          ].map((p) => (
            <div
              key={p.port}
              style={{
                background: '#272727',
                border: '1px solid rgba(183,198,194,0.2)',
                borderRadius: 14,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div className="cs-display" style={{ fontSize: '1.3rem', color: '#ffe17c' }}>{p.name}</div>
              <div style={{ fontSize: '0.82rem', color: '#b7c6c2', flex: 1 }}>{p.desc}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a href={`http://localhost:${p.port}`} target="_blank" rel="noreferrer" className="cs-btn cs-btn-accent cs-btn-sm">
                  Open :{p.port}
                </a>
                {p.isAdmin ? (
                  <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={onOpenAdminLogin}>
                    Admin Login
                  </button>
                ) : (
                  <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={onOpenUserLogin}>
                    User Login
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="cs-card">
        <h3 className="cs-card-title" style={{ marginBottom: 10 }}>
          Your Notifications ({notifications.length})
        </h3>
        {notifications.length === 0 ? (
          <p style={{ color: 'rgba(23,30,25,0.62)', margin: 0 }}>
            {profile ? 'No notifications yet.' : 'Sign in via Email OTP to view your notifications.'}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {notifications.map((n) => (
              <div
                key={n.id}
                style={{
                  background: '#f8f9fa',
                  border: '1px solid rgba(23,30,25,0.1)',
                  borderRadius: 10,
                  padding: '10px 14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{n.title}</strong>
                  <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>{formatRelativeTime(n.createdAt)}</span>
                </div>
                <div style={{ fontSize: '0.82rem', opacity: 0.78, marginTop: 3 }}>{n.body}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
