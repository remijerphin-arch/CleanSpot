'use client';

import React, { useState } from 'react';
import { WASTE_CATEGORY_METADATA } from '../../../../shared/constants/waste-categories.ts';
import type { CleanupTask, Profile, Report } from '../../../../shared/types/domain.ts';
import {
  apiFetch,
  formatRelativeTime,
  prepareImageUpload,
} from '../../../../shared/web-ui/client-helpers.ts';
import { CameraIcon, CheckCircleIcon, DustbinIcon, ShieldAlertIcon } from '../../../../shared/web-ui/Icons.tsx';

export function CleanupHubTab({
  token,
  profile,
  reports,
  tasks,
  onRequireLogin,
  onUpdated,
  onToast,
}: {
  token: string | null;
  profile: Profile | null;
  reports: Report[];
  tasks: CleanupTask[];
  onRequireLogin: () => void;
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'open' | 'mine' | 'review' | 'approved'>('all');
  const [evidenceTaskId, setEvidenceTaskId] = useState<string | null>(null);
  const [beforePhoto, setBeforePhoto] = useState<{ dataUrl: string; sha256Hash: string; mimeType: string; fileSizeBytes: number } | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<{ dataUrl: string; sha256Hash: string; mimeType: string; fileSizeBytes: number } | null>(null);
  const [notes, setNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const reportById = new Map(reports.map((r) => [r.id, r]));

  const filtered = tasks.filter((t) => {
    if (filter === 'open') return t.status === 'open';
    if (filter === 'mine') return t.claimedByUserId === profile?.id;
    if (filter === 'review') return t.status === 'under_review' || t.status === 'submitted';
    if (filter === 'approved') return t.status === 'approved';
    return true;
  });

  async function claimTask(taskId: string) {
    if (!token) return onRequireLogin();
    setBusyId(taskId);
    try {
      const res = await apiFetch<CleanupTask>(`/api/v1/cleanups/${encodeURIComponent(taskId)}/claim`, {
        method: 'POST',
        token,
      });
      if (!res.ok) return onToast(res.error?.message ?? 'Could not claim task.');
      onToast('Task exclusively claimed! Proceed on-site and start cleaning.');
      await onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  async function startTask(taskId: string) {
    if (!token) return onRequireLogin();
    setBusyId(taskId);
    try {
      const res = await apiFetch<CleanupTask>(`/api/v1/cleanups/${encodeURIComponent(taskId)}/start`, {
        method: 'POST',
        token,
      });
      if (!res.ok) return onToast(res.error?.message ?? 'Could not start task.');
      onToast('Cleanup marked IN PROGRESS.');
      await onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  async function submitEvidence(task: CleanupTask) {
    if (!token) return onRequireLogin();
    if (!beforePhoto || !afterPhoto) {
      onToast('Both BEFORE and AFTER evidence photos are mandatory.');
      return;
    }
    const report = reportById.get(task.reportId);
    setBusyId(task.id);
    try {
      const res = await apiFetch(`/api/v1/cleanups/${encodeURIComponent(task.id)}/evidence`, {
        method: 'POST',
        token,
        body: {
          evidence: [
            {
              phase: 'before',
              mediaType: 'image',
              storagePath: beforePhoto.dataUrl,
              mimeType: beforePhoto.mimeType,
              fileSizeBytes: beforePhoto.fileSizeBytes,
              sha256Hash: beforePhoto.sha256Hash,
              latitude: report?.latitude ?? 12.9716,
              longitude: report?.longitude ?? 77.5946,
              capturedAt: new Date(Date.now() - 1_800_000).toISOString(),
              notes: notes || 'Before-cleanup site photo',
            },
            {
              phase: 'after',
              mediaType: 'image',
              storagePath: afterPhoto.dataUrl,
              mimeType: afterPhoto.mimeType,
              fileSizeBytes: afterPhoto.fileSizeBytes,
              sha256Hash: afterPhoto.sha256Hash,
              latitude: report?.latitude ?? 12.9716,
              longitude: report?.longitude ?? 77.5946,
              capturedAt: new Date().toISOString(),
              notes: notes || 'After-cleanup site restored',
            },
          ],
        },
      });
      if (!res.ok) return onToast(res.error?.message ?? 'Evidence submission failed.');
      onToast('Before & After evidence submitted for Admin verification!');
      setEvidenceTaskId(null);
      setBeforePhoto(null);
      setAfterPhoto(null);
      setNotes('');
      await onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="cs-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="cs-display" style={{ margin: 0, fontSize: '1.85rem' }}>
            VOLUNTEER CLEANUP TASKS
          </h2>
          <p className="cs-card-subtitle">
            Exclusive task locking prevents duplicate dispatches. Real before/after photo hashes required.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              ['all', 'All'],
              ['open', 'Open'],
              ['mine', 'Mine'],
              ['review', 'Under Review'],
              ['approved', 'Verified'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`cs-btn cs-btn-sm ${filter === key ? 'cs-btn-primary' : 'cs-btn-outline'}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="cs-card" style={{ textAlign: 'center', padding: 48 }}>
          <DustbinIcon size={34} />
          <h3 style={{ margin: '10px 0 6px' }}>No cleanup tasks in this view</h3>
          <p style={{ margin: 0, color: 'rgba(23,30,25,0.65)', fontSize: '0.9rem' }}>
            Once a citizen waste report is opened for cleanup by Admin/Authority, it appears here for volunteers.
          </p>
        </div>
      ) : (
        <div className="cs-grid-2">
          {filtered.map((task) => {
            const report = reportById.get(task.reportId);
            const isMine = task.claimedByUserId === profile?.id;
            const isModalOpen = evidenceTaskId === task.id;

            return (
              <article key={task.id} className="cs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h3 className="cs-card-title">{task.title}</h3>
                    <p className="cs-card-subtitle">
                      {report ? `${report.address} · ${WASTE_CATEGORY_METADATA[report.wasteCategory].label}` : 'Geo-tagged task'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className="cs-badge cs-badge-yellow">+{task.pointsReward} pts</span>
                    <span className="cs-badge cs-badge-slate">{task.status.replace(/_/g, ' ')}</span>
                  </div>
                </div>

                <div className="cs-alert cs-alert-warn" style={{ padding: '9px 12px' }}>
                  <ShieldAlertIcon size={16} />
                  <span style={{ fontSize: '0.8rem' }}>{task.safetyWarning}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
                  <span style={{ fontSize: '0.76rem', opacity: 0.65 }}>Updated {formatRelativeTime(task.updatedAt)}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {task.status === 'open' && (
                      <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" disabled={busyId === task.id} onClick={() => void claimTask(task.id)}>
                        Claim Exclusively
                      </button>
                    )}
                    {task.status === 'claimed' && isMine && (
                      <button type="button" className="cs-btn cs-btn-accent cs-btn-sm" disabled={busyId === task.id} onClick={() => void startTask(task.id)}>
                        Start Cleanup
                      </button>
                    )}
                    {(task.status === 'claimed' || task.status === 'in_progress') && isMine && (
                      <button type="button" className="cs-btn cs-btn-primary cs-btn-sm" onClick={() => setEvidenceTaskId(isModalOpen ? null : task.id)}>
                        <CameraIcon size={14} /> {isModalOpen ? 'Close Uploader' : 'Upload Before & After'}
                      </button>
                    )}
                    {task.status === 'approved' && (
                      <span className="cs-badge cs-badge-green">
                        <CheckCircleIcon size={13} /> Reward Credited
                      </span>
                    )}
                  </div>
                </div>

                {isModalOpen && (
                  <div style={{ borderTop: '1px solid rgba(23,30,25,0.1)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="cs-grid-2">
                      <div className="cs-field">
                        <label className="cs-label">BEFORE Photo</label>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void prepareImageUpload(f).then(setBeforePhoto);
                          }}
                        />
                        {beforePhoto && <span className="cs-badge cs-badge-green">SHA: {beforePhoto.sha256Hash.slice(0, 8)}…</span>}
                      </div>
                      <div className="cs-field">
                        <label className="cs-label">AFTER Photo</label>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void prepareImageUpload(f).then(setAfterPhoto);
                          }}
                        />
                        {afterPhoto && <span className="cs-badge cs-badge-green">SHA: {afterPhoto.sha256Hash.slice(0, 8)}…</span>}
                      </div>
                    </div>
                    <input className="cs-input" placeholder="Cleanup notes..." value={notes} onChange={(e) => setNotes(e.target.value)} />
                    <button
                      type="button"
                      className="cs-btn cs-btn-yellow-anton"
                      disabled={busyId === task.id || !beforePhoto || !afterPhoto}
                      onClick={() => void submitEvidence(task)}
                    >
                      Submit Before & After Proof
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
