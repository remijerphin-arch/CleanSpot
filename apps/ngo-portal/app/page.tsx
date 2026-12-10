'use client';

import React, { useState } from 'react';
import { WASTE_CATEGORY_METADATA } from '../../../shared/constants/waste-categories.ts';
import { UserAuthModal, UserOnboardingModal } from '../../../shared/web-ui/AuthModals.tsx';
import { HotspotMap } from '../../../shared/web-ui/HotspotMap.tsx';
import { PortalHeader } from '../../../shared/web-ui/PortalHeader.tsx';
import { apiFetch, formatRelativeTime } from '../../../shared/web-ui/client-helpers.ts';
import { useCleanSpotWorkspace } from '../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { MapPinIcon, ShieldAlertIcon, UsersIcon } from '../../../shared/web-ui/Icons.tsx';

export default function NgoPortal() {
  const [activeTab, setActiveTab] = useState('opportunities');
  const [showAuth, setShowAuth] = useState(false);
  const ws = useCleanSpotWorkspace('cleanspot_ngo_token');
  const [eventTitle, setEventTitle] = useState('');
  const [eventAddress, setEventAddress] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [capacity, setCapacity] = useState(30);

  const hazardousReportIds = new Set(
    ws.reports.filter((r) => r.hazardLevel === 'hazardous_authority_only').map((r) => r.id),
  );
  const reportById = new Map(ws.reports.map((r) => [r.id, r]));
  const safeOpenTasks = ws.tasks.filter(
    (t) => t.status === 'open' && !hazardousReportIds.has(t.reportId),
  );
  const ngoClaimedTasks = ws.tasks.filter((t) => t.claimedByUserId === ws.profile?.id);

  async function claimForNgo(taskId: string) {
    if (!ws.token) return setShowAuth(true);
    const res = await apiFetch(`/api/v1/cleanups/${encodeURIComponent(taskId)}/claim`, {
      method: 'POST',
      token: ws.token,
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Claim failed.');
    ws.showToast('Task claimed for NGO crew!');
    await ws.refreshAll();
  }

  async function createDrive(e: React.FormEvent) {
    e.preventDefault();
    if (!ws.token) return setShowAuth(true);
    const res = await apiFetch('/api/v1/events', {
      method: 'POST',
      token: ws.token,
      body: {
        title: eventTitle,
        address: eventAddress,
        description: eventDesc,
        volunteerCapacity: capacity,
      },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Could not create cleanup drive.');
    setEventTitle('');
    setEventAddress('');
    setEventDesc('');
    ws.showToast('Community cleanup drive published!');
    await ws.refreshAll();
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PortalHeader
        portalTitle="NGO Portal"
        tabs={[
          { key: 'opportunities', label: `Safe Tasks (${safeOpenTasks.length})` },
          { key: 'drives', label: `Drives (${ws.events.length})` },
          { key: 'map', label: 'Dustbin Map' },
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
        primaryCtaLabel="NGO Login"
        onPrimaryCta={() => setShowAuth(true)}
      />

      <main className="cs-main">
        <div className="cs-grid-3">
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Volunteer-Safe Open Tasks</span>
            <span className="cs-kpi-value">{safeOpenTasks.length}</span>
            <span className="cs-kpi-foot">Hazardous sites auto-excluded</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Active NGO Claims</span>
            <span className="cs-kpi-value">{ngoClaimedTasks.length}</span>
            <span className="cs-kpi-foot">Assigned to your coordinator account</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Scheduled Drives</span>
            <span className="cs-kpi-value">{ws.events.length}</span>
            <span className="cs-kpi-foot">Open for volunteer RSVPs</span>
          </div>
        </div>

        {activeTab === 'opportunities' && (
          <div className="cs-grid-2">
            {safeOpenTasks.length === 0 ? (
              <div className="cs-card">No open safe cleanup tasks right now.</div>
            ) : (
              safeOpenTasks.map((task) => {
                const report = reportById.get(task.reportId);
                return (
                  <article key={task.id} className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 className="cs-card-title">{task.title}</h3>
                      <span className="cs-badge cs-badge-yellow">+{task.pointsReward} pts</span>
                    </div>
                    {report && (
                      <div style={{ fontSize: '0.82rem', opacity: 0.72 }}>
                        <MapPinIcon size={13} /> {report.address} · {WASTE_CATEGORY_METADATA[report.wasteCategory].label}
                      </div>
                    )}
                    <div className="cs-alert cs-alert-warn" style={{ padding: '8px 10px' }}>
                      <ShieldAlertIcon size={15} />
                      <span style={{ fontSize: '0.78rem' }}>{task.safetyWarning}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                      <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>Opened {formatRelativeTime(task.createdAt)}</span>
                      <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" onClick={() => void claimForNgo(task.id)}>
                        Claim for NGO Team
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'drives' && (
          <div className="cs-split-main">
            <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="cs-card-header" style={{ marginBottom: 0 }}>
                <h2 className="cs-card-title">Scheduled Group Cleanup Drives</h2>
                <UsersIcon size={18} />
              </div>
              {ws.events.length === 0 ? (
                <p style={{ opacity: 0.65 }}>No drives scheduled yet.</p>
              ) : (
                ws.events.map((ev) => (
                  <div key={ev.id} style={{ border: '1px solid rgba(23,30,25,0.12)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <strong>{ev.title}</strong>
                      <span className="cs-badge cs-badge-yellow">{ev.rsvpUserIds.length}/{ev.volunteerCapacity} RSVPs</span>
                    </div>
                    <div style={{ fontSize: '0.82rem', opacity: 0.72 }}>{ev.address}</div>
                    <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.65 }}>{ev.description}</p>
                  </div>
                ))
              )}
            </div>

            <form className="cs-card" onSubmit={(e) => void createDrive(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 className="cs-card-title">Schedule New Cleanup Drive</h3>
              <input className="cs-input" placeholder="Drive title" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} required />
              <input className="cs-input" placeholder="Meeting point address" value={eventAddress} onChange={(e) => setEventAddress(e.target.value)} required />
              <textarea className="cs-textarea" rows={3} placeholder="Safety gear, gloves, sorting instructions..." value={eventDesc} onChange={(e) => setEventDesc(e.target.value)} />
              <div className="cs-field">
                <label className="cs-label">Volunteer Capacity</label>
                <input type="number" className="cs-input" min={5} max={250} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
              </div>
              <button type="submit" className="cs-btn cs-btn-yellow-anton">Publish Cleanup Drive</button>
            </form>
          </div>
        )}

        {activeTab === 'map' && (
          <div className="cs-split-main">
            <div className="cs-card">
              <h2 className="cs-card-title" style={{ marginBottom: 12 }}>Google Maps Dustbin View</h2>
              <HotspotMap reports={ws.reports} mapsConfigured={ws.mapsConfigured} />
            </div>
            <div className="cs-card">
              <h3 className="cs-card-title" style={{ marginBottom: 10 }}>Adopted Streets</h3>
              {ws.adoptedStreets.length === 0 ? (
                <p style={{ opacity: 0.65 }}>No adopted streets yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {ws.adoptedStreets.map((s) => (
                    <div key={s.id} style={{ background: '#f8f9fa', padding: 12, borderRadius: 10 }}>
                      <strong>{s.streetName}</strong>
                      <div style={{ fontSize: '0.78rem', opacity: 0.72 }}>
                        {s.adopterName} · {s.cleanupsCompleted} verified cleanups
                      </div>
                    </div>
                  ))}
                </div>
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
