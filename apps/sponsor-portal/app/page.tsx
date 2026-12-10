'use client';

import React, { useState } from 'react';
import { WASTE_CATEGORY_METADATA } from '../../../shared/constants/waste-categories.ts';
import { UserAuthModal, UserOnboardingModal } from '../../../shared/web-ui/AuthModals.tsx';
import { CleanlinessScoreCard } from '../../../shared/web-ui/CleanlinessScoreCard.tsx';
import { PortalHeader } from '../../../shared/web-ui/PortalHeader.tsx';
import { apiFetch, formatRelativeTime } from '../../../shared/web-ui/client-helpers.ts';
import { useCleanSpotWorkspace } from '../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { CheckCircleIcon, DownloadIcon } from '../../../shared/web-ui/Icons.tsx';

export default function SponsorPortal() {
  const [activeTab, setActiveTab] = useState('impact');
  const [showAuth, setShowAuth] = useState(false);
  const ws = useCleanSpotWorkspace('cleanspot_sponsor_token');
  const [title, setTitle] = useState('');
  const [neighbourhood, setNeighbourhood] = useState('');
  const [budget, setBudget] = useState(150000);
  const [target, setTarget] = useState(30);
  const [desc, setDesc] = useState('');

  const verifiedCleanups = ws.reports.filter((r) => r.status === 'COMPLETED');

  async function proposeCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!ws.token) return setShowAuth(true);
    const res = await apiFetch('/api/v1/campaigns', {
      method: 'POST',
      token: ws.token,
      body: {
        title,
        neighbourhoodLabel: neighbourhood,
        budgetAmount: budget,
        fundedCleanupsTarget: target,
        description: desc,
      },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Could not submit CSR proposal.');
    setTitle('');
    setDesc('');
    ws.showToast('CSR Campaign submitted for Admin approval.');
    await ws.refreshAll();
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PortalHeader
        portalTitle="CSR Sponsor Portal"
        tabs={[
          { key: 'impact', label: 'Verified Impact' },
          { key: 'campaigns', label: `Campaigns (${ws.campaigns.length})` },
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
        primaryCtaLabel="Sponsor Login"
        onPrimaryCta={() => setShowAuth(true)}
      />

      <main className="cs-main">
        <div className="cs-alert cs-alert-info">
          <strong>Governance Safeguard:</strong> Sponsors have strict read-only visibility into verified cleanup
          outcomes and cleanliness analytics. Verification approvals remain independent.
        </div>

        <div className="cs-grid-3">
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Verified Cleanups</span>
            <span className="cs-kpi-value">{verifiedCleanups.length}</span>
            <span className="cs-kpi-foot">Backed by GPS before/after proof</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">Cleanliness Score</span>
            <span className="cs-kpi-value">{ws.cleanliness ? Math.round(ws.cleanliness.score) : '—'}</span>
            <span className="cs-kpi-foot">Explainable composite index</span>
          </div>
          <div className="cs-kpi-card">
            <span className="cs-kpi-label">CSR Commitments</span>
            <span className="cs-kpi-value">
              ₹{ws.campaigns.reduce((acc, c) => acc + c.budgetAmount, 0).toLocaleString('en-IN')}
            </span>
            <span className="cs-kpi-foot">Across {ws.campaigns.length} programs</span>
          </div>
        </div>

        {activeTab === 'impact' && (
          <div className="cs-split-main">
            <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="cs-card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="cs-card-title">Verified Environmental Outcomes</h2>
                  <p className="cs-card-subtitle">Download auditable CSR impact datasets</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a href={`${ws.apiBaseUrl}/api/v1/analytics/export?format=csv`} className="cs-btn cs-btn-accent cs-btn-sm">
                    <DownloadIcon size={14} /> Export CSV
                  </a>
                  <a href={`${ws.apiBaseUrl}/api/v1/analytics/export?format=json`} target="_blank" rel="noreferrer" className="cs-btn cs-btn-outline cs-btn-sm">
                    JSON Audit
                  </a>
                </div>
              </div>

              <div className="cs-table-wrap">
                <table className="cs-table">
                  <thead>
                    <tr>
                      <th>Location</th>
                      <th>Category</th>
                      <th>Severity</th>
                      <th>Verified Clean</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verifiedCleanups.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ opacity: 0.65 }}>No verified cleanups recorded yet.</td>
                      </tr>
                    ) : (
                      verifiedCleanups.map((r) => (
                        <tr key={r.id}>
                          <td><strong>{r.address}</strong></td>
                          <td>{WASTE_CATEGORY_METADATA[r.wasteCategory].label}</td>
                          <td>{r.severity.toUpperCase()}</td>
                          <td>
                            <span className="cs-badge cs-badge-green">
                              <CheckCircleIcon size={12} /> {r.completedAt ? formatRelativeTime(r.completedAt) : 'Verified'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <CleanlinessScoreCard score={ws.cleanliness} title="CSR Impact Score" />
          </div>
        )}

        {activeTab === 'campaigns' && (
          <div className="cs-split-main">
            <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 className="cs-card-title">Sponsored Neighbourhood Programs</h2>
              {ws.campaigns.length === 0 ? (
                <p style={{ opacity: 0.65 }}>No CSR campaigns submitted yet.</p>
              ) : (
                ws.campaigns.map((c) => {
                  const pct = Math.min(100, Math.round((c.fundedCleanupsCompleted / c.fundedCleanupsTarget) * 100));
                  return (
                    <div key={c.id} style={{ border: '1px solid rgba(23,30,25,0.12)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{c.title}</strong>
                        <span className="cs-badge cs-badge-yellow">{c.status.replace(/_/g, ' ')}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', opacity: 0.72 }}>
                        {c.neighbourhoodLabel} · Budget: ₹{c.budgetAmount.toLocaleString('en-IN')}
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.65 }}>{c.description}</p>
                      <div className="cs-progress-track">
                        <div className="cs-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form className="cs-card" onSubmit={(e) => void proposeCampaign(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 className="cs-card-title">Propose CSR Sponsorship Campaign</h3>
              <input className="cs-input" placeholder="Campaign title" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <input className="cs-input" placeholder="Target neighbourhoods" value={neighbourhood} onChange={(e) => setNeighbourhood(e.target.value)} required />
              <div className="cs-grid-2">
                <div className="cs-field">
                  <label className="cs-label">Budget (INR)</label>
                  <input type="number" className="cs-input" value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
                </div>
                <div className="cs-field">
                  <label className="cs-label">Target Cleanups</label>
                  <input type="number" className="cs-input" value={target} onChange={(e) => setTarget(Number(e.target.value))} />
                </div>
              </div>
              <textarea className="cs-textarea" rows={3} placeholder="Describe funded safety kits or cleanup goals..." value={desc} onChange={(e) => setDesc(e.target.value)} />
              <button type="submit" className="cs-btn cs-btn-yellow-anton">Submit CSR Proposal</button>
            </form>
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
