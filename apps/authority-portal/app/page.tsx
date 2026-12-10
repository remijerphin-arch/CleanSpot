'use client';

import React, { useState } from 'react';
import { WASTE_CATEGORY_METADATA } from '../../../shared/constants/waste-categories.ts';
import { UserAuthModal, UserOnboardingModal } from '../../../shared/web-ui/AuthModals.tsx';
import { HotspotMap } from '../../../shared/web-ui/HotspotMap.tsx';
import { PortalHeader } from '../../../shared/web-ui/PortalHeader.tsx';
import {
  apiFetch,
  formatRelativeTime,
  resolveMediaUrl,
  STATUS_BADGE_MAP,
} from '../../../shared/web-ui/client-helpers.ts';
import { useCleanSpotWorkspace } from '../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { ShieldAlertIcon } from '../../../shared/web-ui/Icons.tsx';

export default function AuthorityPortal() {
  const [activeTab, setActiveTab] = useState('queue');
  const [showAuth, setShowAuth] = useState(false);
  const ws = useCleanSpotWorkspace('cleanspot_authority_token');
  const [reason, setReason] = useState('Dispatched municipal sanitation & hazmat unit.');

  const urgentQueue = ws.reports.filter(
    (r) =>
      r.escalatedToAuthority ||
      r.hazardLevel === 'hazardous_authority_only' ||
      r.severity === 'critical' ||
      r.severity === 'high',
  );
  const hazardousOnly = ws.reports.filter((r) => r.hazardLevel === 'hazardous_authority_only');

  async function updateOfficialStatus(
    reportId: string,
    toStatus: 'VERIFIED' | 'OPEN_FOR_CLEANUP' | 'REJECTED' | 'DISPUTED',
  ) {
    if (!ws.token) return setShowAuth(true);
    const res = await apiFetch(`/api/v1/reports/${encodeURIComponent(reportId)}/transition`, {
      method: 'POST',
      token: ws.token,
      body: { toStatus, reason },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Official transition failed.');
    ws.showToast(`Municipal status updated to ${toStatus}`);
    await ws.refreshAll();
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PortalHeader
        portalTitle="Municipal Authority"
        tabs={[
          { key: 'queue', label: `Escalated Queue (${urgentQueue.length})` },
          { key: 'hotspots', label: `Recurrence SLA (${ws.hotspots.length})` },
        ]}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        locale={ws.locale}
        onChangeLocale={(loc) => void ws.changeLocale(loc)}
        profile={ws.profile}
        onOpenUserLogin={() => setShowAuth(true)}
        onLogout={ws.logout}
        apiHealthy={ws.apiHealthy}
        onRefresh={() => void ws.refreshAll()}
        primaryCtaLabel="Officer Login"
        onPrimaryCta={() => setShowAuth(true)}
      />

      <main className="cs-main">
        <div className="cs-grid-3">
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Hazardous Authority-Only</span>
            <span className="cs-kpi-value" style={{ color: '#a8182e' }}>{hazardousOnly.length}</span>
            <span className="cs-kpi-foot">Blocked from volunteer claiming</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Urgent Escalations</span>
            <span className="cs-kpi-value">{urgentQueue.length}</span>
            <span className="cs-kpi-foot">Active municipal jurisdiction</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Recurring Hotspots</span>
            <span className="cs-kpi-value">{ws.hotspots.filter((h) => h.isRecurring).length}</span>
            <span className="cs-kpi-foot">Repeat patrol zones</span>
          </div>
        </div>

        {activeTab === 'queue' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="cs-card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <label className="cs-label" htmlFor="auth-reason" style={{ whiteSpace: 'nowrap' }}>
                Audit Reason:
              </label>
              <input
                id="auth-reason"
                className="cs-input"
                style={{ flex: 1, minWidth: 260 }}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            {urgentQueue.length === 0 ? (
              <div className="cs-card">No hazardous or high-severity reports escalated yet.</div>
            ) : (
              <div className="cs-grid-2">
                {urgentQueue.map((report) => {
                  const meta = WASTE_CATEGORY_METADATA[report.wasteCategory];
                  const isBioOrChem = report.hazardLevel === 'hazardous_authority_only';
                  return (
                    <article key={report.id} className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                        <div>
                          <h3 className="cs-card-title">{meta.label}</h3>
                          <p className="cs-card-subtitle">
                            {report.address} · {formatRelativeTime(report.createdAt)}
                          </p>
                        </div>
                        <span className={`cs-badge cs-badge-${STATUS_BADGE_MAP[report.status].tone}`}>
                          {STATUS_BADGE_MAP[report.status].label}
                        </span>
                      </div>

                      {report.images?.[0] && (
                        <img src={resolveMediaUrl(report.images[0].storagePath)} alt={report.address} className="cs-img-frame" />
                      )}

                      <div className={`cs-alert ${isBioOrChem ? 'cs-alert-danger' : 'cs-alert-warn'}`}>
                        <ShieldAlertIcon size={17} />
                        <div style={{ fontSize: '0.8rem' }}>
                          <strong>{isBioOrChem ? 'BIOHAZARD / HAZMAT DISPATCH:' : 'HIGH SEVERITY:'}</strong>{' '}
                          {meta.safetyWarning}
                        </div>
                      </div>

                      <p style={{ margin: 0, fontSize: '0.86rem' }}>{report.description}</p>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
                        {report.status === 'AI_REVIEW' && (
                          <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" onClick={() => void updateOfficialStatus(report.id, 'VERIFIED')}>
                            Confirm Official Hazard
                          </button>
                        )}
                        {report.status === 'VERIFIED' && meta.volunteerEligible && (
                          <button type="button" className="cs-btn cs-btn-accent cs-btn-sm" onClick={() => void updateOfficialStatus(report.id, 'OPEN_FOR_CLEANUP')}>
                            Authorize Community Cleanup
                          </button>
                        )}
                        {report.status !== 'COMPLETED' && report.status !== 'REJECTED' && (
                          <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={() => void updateOfficialStatus(report.id, 'DISPUTED')}>
                            Flag Investigation
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'hotspots' && (
          <div className="cs-split-main">
            <div className="cs-card">
              <h2 className="cs-card-title" style={{ marginBottom: 12 }}>Municipal Google Dustbin Map</h2>
              <HotspotMap reports={urgentQueue} mapsConfigured={ws.mapsConfigured} />
            </div>
            <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 className="cs-card-title">Inspection SLA Schedule</h3>
              {ws.hotspots.length === 0 ? (
                <p style={{ opacity: 0.65 }}>No hotspot clusters recorded yet.</p>
              ) : (
                ws.hotspots.map((hs) => (
                  <div key={hs.id} style={{ border: '1px solid rgba(23,30,25,0.12)', borderRadius: 10, padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="cs-mono" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {hs.centerLatitude.toFixed(4)}, {hs.centerLongitude.toFixed(4)}
                      </span>
                      <span className={`cs-badge ${hs.prediction.riskBand === 'high' ? 'cs-badge-red' : 'cs-badge-amber'}`}>
                        Every {hs.prediction.recommendedInspectionDays}d
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', opacity: 0.72, marginTop: 4 }}>{hs.prediction.rationale}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {showAuth && (
        <UserAuthModal
          onClose={() => setShowAuth(false)}
          onAuthenticated={(tok, prof, onboarding) => {
            ws.setAuthenticatedSession(tok, prof, onboarding);
            setShowAuth(false);
          }}
          onToast={ws.showToast}
        />
      )}

      {ws.token && ws.profile && ws.needsOnboarding && (
        <UserOnboardingModal
          profile={ws.profile}
          token={ws.token}
          onCompleted={(tok, updated) => ws.setAuthenticatedSession(tok, updated, false)}
          onToast={ws.showToast}
        />
      )}

      {ws.toast && <div className="cs-toast">{ws.toast}</div>}
    </div>
  );
}
