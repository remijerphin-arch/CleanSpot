'use client';

import React, { useEffect, useState } from 'react';
import { WASTE_CATEGORY_METADATA } from '../../../shared/constants/waste-categories.ts';
import type { AuditLogEntry, CleanupEvidence, Profile } from '../../../shared/types/domain.ts';
import { AdminAuthPanel } from '../../../shared/web-ui/AuthModals.tsx';
import { CleanlinessScoreCard } from '../../../shared/web-ui/CleanlinessScoreCard.tsx';
import { HotspotMap } from '../../../shared/web-ui/HotspotMap.tsx';
import { PortalHeader } from '../../../shared/web-ui/PortalHeader.tsx';
import {
  apiFetch,
  formatRelativeTime,
  resolveMediaUrl,
  ROLE_LABELS,
  STATUS_BADGE_MAP,
} from '../../../shared/web-ui/client-helpers.ts';
import { useCleanSpotWorkspace } from '../../../shared/web-ui/useCleanSpotWorkspace.ts';
import { CheckCircleIcon, ShieldAlertIcon } from '../../../shared/web-ui/Icons.tsx';

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const ws = useCleanSpotWorkspace('cleanspot_admin_token');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [evidenceMap, setEvidenceMap] = useState<Record<string, CleanupEvidence[]>>({});
  const [decisionNotes, setDecisionNotes] = useState('Verified clean after inspecting GPS-tagged before/after media.');

  const [rewardTitle, setRewardTitle] = useState('');
  const [rewardPartner, setRewardPartner] = useState('');
  const [rewardCost, setRewardCost] = useState(150);
  const [rewardStock, setRewardStock] = useState(25);
  const [rewardDesc, setRewardDesc] = useState('');

  const isAdmin = ws.profile?.primaryRole === 'admin';
  const pendingTasks = ws.tasks.filter((t) => t.status === 'under_review' || t.status === 'submitted');
  const triageReports = ws.reports.filter((r) => r.status === 'AI_REVIEW' || r.status === 'VERIFIED');
  const completedCount = ws.reports.filter((r) => r.status === 'COMPLETED').length;
  const hazardCount = ws.reports.filter((r) => r.escalatedToAuthority).length;

  useEffect(() => {
    if (ws.token && isAdmin) {
      void Promise.all([
        apiFetch<{ items: AuditLogEntry[] }>('/api/v1/audit-logs', { token: ws.token }),
        apiFetch<{ items: Profile[] }>('/api/v1/admin/users', { token: ws.token }),
      ]).then(([auditRes, usersRes]) => {
        if (auditRes.ok && auditRes.data) setAuditLogs(auditRes.data.items);
        if (usersRes.ok && usersRes.data) setUsers(usersRes.data.items);
      });
    }
  }, [ws.token, isAdmin, ws.reports.length, ws.tasks.length]);

  useEffect(() => {
    if (!isAdmin) return;
    for (const task of pendingTasks) {
      if (evidenceMap[task.id]) continue;
      void apiFetch<{ evidence: CleanupEvidence[] }>(
        `/api/v1/cleanups/${encodeURIComponent(task.id)}/evidence`,
      ).then((res) => {
        if (res.ok && res.data) {
          setEvidenceMap((prev) => ({ ...prev, [task.id]: res.data!.evidence }));
        }
      });
    }
  }, [isAdmin, pendingTasks, evidenceMap]);

  async function verifyCleanup(taskId: string, decision: 'approved' | 'rejected') {
    if (!ws.token) return;
    const res = await apiFetch(`/api/v1/cleanups/${encodeURIComponent(taskId)}/verify`, {
      method: 'POST',
      token: ws.token,
      body: { decision, notes: decisionNotes },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Verification failed.');
    ws.showToast(decision === 'approved' ? 'Cleanup approved and EcoPoints credited!' : 'Cleanup rejected.');
    await ws.refreshAll();
  }

  async function transitionReport(
    reportId: string,
    toStatus: 'VERIFIED' | 'OPEN_FOR_CLEANUP' | 'REJECTED',
    reason: string,
  ) {
    if (!ws.token) return;
    const res = await apiFetch(`/api/v1/reports/${encodeURIComponent(reportId)}/transition`, {
      method: 'POST',
      token: ws.token,
      body: { toStatus, reason },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Transition failed.');
    ws.showToast(`Report updated to ${toStatus}`);
    await ws.refreshAll();
  }

  async function createReward(e: React.FormEvent) {
    e.preventDefault();
    if (!ws.token) return;
    const res = await apiFetch('/api/v1/rewards/catalog', {
      method: 'POST',
      token: ws.token,
      body: {
        title: rewardTitle,
        partnerName: rewardPartner,
        pointsCost: rewardCost,
        stockRemaining: rewardStock,
        description: rewardDesc,
        category: 'voucher',
      },
    });
    if (!res.ok) return ws.showToast(res.error?.message ?? 'Could not add reward.');
    setRewardTitle('');
    setRewardPartner('');
    setRewardDesc('');
    ws.showToast('Eco-Reward published to catalog!');
    await ws.refreshAll();
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PortalHeader
        portalTitle="Admin Command"
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'verify', label: `Verify (${pendingTasks.length})` },
          { key: 'triage', label: `Triage (${triageReports.length})` },
          { key: 'rewards', label: 'Rewards Catalog' },
          { key: 'audit', label: 'Users & Audit' },
        ]}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        locale={ws.locale}
        onChangeLocale={(loc) => void ws.changeLocale(loc)}
        profile={isAdmin ? ws.profile : null}
        onLogout={ws.logout}
        apiHealthy={ws.apiHealthy}
        onRefresh={() => void ws.refreshAll()}
      />

      {!isAdmin ? (
        <main className="cs-main cs-grid-bg" style={{ flex: 1, justifyContent: 'center', paddingTop: 48 }}>
          <AdminAuthPanel
            onAuthenticated={(tok, prof) => {
              ws.setAuthenticatedSession(tok, prof, false);
            }}
            onToast={ws.showToast}
          />
        </main>
      ) : (
        <main className="cs-main">
          <div className="cs-grid-4">
            <div className="cs-kpi-card">
              <span className="cs-kpi-label">Dustbin Reports</span>
              <span className="cs-kpi-value">{ws.reports.length}</span>
              <span className="cs-kpi-foot">{completedCount} verified clean</span>
            </div>
            <div className="cs-kpi-card">
              <span className="cs-kpi-label">Pending Verifications</span>
              <span className="cs-kpi-value">{pendingTasks.length}</span>
              <span className="cs-kpi-foot">Before & after reviews</span>
            </div>
            <div className="cs-kpi-card">
              <span className="cs-kpi-label">Report Triage</span>
              <span className="cs-kpi-value">{triageReports.length}</span>
              <span className="cs-kpi-foot">Awaiting action</span>
            </div>
            <div className="cs-kpi-card">
              <span className="cs-kpi-label">Hazard Escalations</span>
              <span className="cs-kpi-value">{hazardCount}</span>
              <span className="cs-kpi-foot">Municipal priority</span>
            </div>
          </div>

          {activeTab === 'overview' && (
            <div className="cs-split-main">
              <div className="cs-card">
                <div className="cs-card-header">
                  <div>
                    <h2 className="cs-display" style={{ margin: 0, fontSize: '1.85rem' }}>
                      GOOGLE MAPS DUSTBIN RADAR
                    </h2>
                    <p className="cs-card-subtitle">Live spatial view across all submitted reports</p>
                  </div>
                </div>
                <HotspotMap reports={ws.reports} mapsConfigured={ws.mapsConfigured} />
              </div>
              <CleanlinessScoreCard score={ws.cleanliness} title="Citywide Cleanliness Index" />
            </div>
          )}

          {activeTab === 'verify' && (
            <div className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <h2 className="cs-display" style={{ margin: 0, fontSize: '1.85rem' }}>
                BEFORE & AFTER VERIFICATION QUEUE
              </h2>
              {pendingTasks.length === 0 ? (
                <div className="cs-alert cs-alert-success">No cleanup tasks awaiting verification right now.</div>
              ) : (
                pendingTasks.map((task) => {
                  const items = evidenceMap[task.id] ?? [];
                  const before = items.find((i) => i.phase === 'before');
                  const after = items.find((i) => i.phase === 'after');
                  return (
                    <div key={task.id} style={{ border: '1px solid rgba(23,30,25,0.14)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{task.title}</strong>
                        <span className="cs-badge cs-badge-yellow">+{task.pointsReward} pts</span>
                      </div>
                      <div className="cs-grid-2">
                        <div>
                          <div className="cs-label" style={{ marginBottom: 4 }}>BEFORE</div>
                          {before && <img src={resolveMediaUrl(before.storagePath)} alt="Before" className="cs-img-frame" />}
                        </div>
                        <div>
                          <div className="cs-label" style={{ marginBottom: 4 }}>AFTER</div>
                          {after && <img src={resolveMediaUrl(after.storagePath)} alt="After" className="cs-img-frame" />}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <input className="cs-input" style={{ flex: 1, minWidth: 240 }} value={decisionNotes} onChange={(e) => setDecisionNotes(e.target.value)} />
                        <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" onClick={() => void verifyCleanup(task.id, 'approved')}>
                          <CheckCircleIcon size={14} /> Approve & Credit Points
                        </button>
                        <button type="button" className="cs-btn cs-btn-danger cs-btn-sm" onClick={() => void verifyCleanup(task.id, 'rejected')}>
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'triage' && (
            <div className="cs-card">
              <h2 className="cs-display" style={{ margin: '0 0 14px', fontSize: '1.85rem' }}>REPORT MODERATION & ROUTING</h2>
              <div className="cs-table-wrap">
                <table className="cs-table">
                  <thead>
                    <tr>
                      <th>Report</th>
                      <th>Category</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ws.reports.map((r) => {
                      const meta = WASTE_CATEGORY_METADATA[r.wasteCategory];
                      return (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.address}</strong>
                            <div style={{ fontSize: '0.78rem', opacity: 0.72 }}>{r.description}</div>
                          </td>
                          <td>
                            <div>{meta.label}</div>
                            {meta.hazardLevel === 'hazardous_authority_only' && (
                              <span className="cs-badge cs-badge-red">
                                <ShieldAlertIcon size={12} /> Authority Only
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`cs-badge cs-badge-${STATUS_BADGE_MAP[r.status].tone}`}>
                              {STATUS_BADGE_MAP[r.status].label}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {r.status === 'AI_REVIEW' && (
                                <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={() => void transitionReport(r.id, 'VERIFIED', 'Verified by Admin')}>
                                  Verify
                                </button>
                              )}
                              {r.status === 'VERIFIED' && meta.volunteerEligible && (
                                <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" onClick={() => void transitionReport(r.id, 'OPEN_FOR_CLEANUP', 'Opened for community volunteers')}>
                                  Open Cleanup
                                </button>
                              )}
                              {(r.status === 'AI_REVIEW' || r.status === 'VERIFIED') && (
                                <button type="button" className="cs-btn cs-btn-danger cs-btn-sm" onClick={() => void transitionReport(r.id, 'REJECTED', 'Rejected by Admin')}>
                                  Reject
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'rewards' && (
            <div className="cs-split-main">
              <div className="cs-card">
                <h2 className="cs-display" style={{ margin: '0 0 12px', fontSize: '1.8rem' }}>ACTIVE REWARDS CATALOG</h2>
                {ws.catalog.length === 0 ? (
                  <p style={{ opacity: 0.65 }}>No rewards added yet. Create your first real reward item on the right.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {ws.catalog.map((item) => (
                      <div key={item.id} style={{ border: '1px solid rgba(23,30,25,0.12)', borderRadius: 12, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <strong>{item.title}</strong>
                          <div style={{ fontSize: '0.78rem', opacity: 0.7 }}>{item.partnerName} · Stock: {item.stockRemaining}</div>
                        </div>
                        <span className="cs-badge cs-badge-yellow">{item.pointsCost} pts</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form className="cs-card" onSubmit={(e) => void createReward(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h3 className="cs-card-title">Add Eco-Reward Item</h3>
                <input className="cs-input" placeholder="Reward title" value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} required />
                <input className="cs-input" placeholder="Partner / Sponsor name" value={rewardPartner} onChange={(e) => setRewardPartner(e.target.value)} required />
                <div className="cs-grid-2">
                  <div className="cs-field">
                    <label className="cs-label">Points Cost</label>
                    <input type="number" className="cs-input" min={10} value={rewardCost} onChange={(e) => setRewardCost(Number(e.target.value))} />
                  </div>
                  <div className="cs-field">
                    <label className="cs-label">Stock</label>
                    <input type="number" className="cs-input" min={1} value={rewardStock} onChange={(e) => setRewardStock(Number(e.target.value))} />
                  </div>
                </div>
                <textarea className="cs-textarea" rows={2} placeholder="Description..." value={rewardDesc} onChange={(e) => setRewardDesc(e.target.value)} />
                <button type="submit" className="cs-btn cs-btn-yellow-anton">Publish Reward</button>
              </form>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="cs-grid-2">
              <div className="cs-card">
                <h2 className="cs-card-title" style={{ marginBottom: 12 }}>System Audit Trail ({auditLogs.length})</h2>
                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Entity</th>
                        <th>When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td><strong className="cs-mono">{log.action}</strong></td>
                          <td>{log.entityType}</td>
                          <td>{formatRelativeTime(log.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="cs-card">
                <h2 className="cs-card-title" style={{ marginBottom: 12 }}>Registered Accounts ({users.length})</h2>
                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td><strong>{u.displayName || u.fullName || 'Pending Onboarding'}</strong></td>
                          <td className="cs-mono" style={{ fontSize: '0.78rem' }}>{u.email ?? u.username ?? '—'}</td>
                          <td>{ROLE_LABELS[u.primaryRole]}</td>
                          <td>{u.pointsBalance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {ws.toast && <div className="cs-toast">{ws.toast}</div>}
    </div>
  );
}
