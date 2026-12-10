'use client';

import React, { useEffect, useState } from 'react';
import { getLocaleDictionary } from '../../../../modules/multilingual-support/translator.ts';
import { WASTE_CATEGORY_METADATA } from '../../../../shared/constants/waste-categories.ts';
import type {
  CleanupEvidence,
  CleanupTask,
  CleanupVerification,
  CleanlinessScore,
  Report,
  ReportStatusHistoryEntry,
  SupportedLocale,
} from '../../../../shared/types/domain.ts';
import { CleanlinessScoreCard } from '../../../../shared/web-ui/CleanlinessScoreCard.tsx';
import { HotspotMap } from '../../../../shared/web-ui/HotspotMap.tsx';
import {
  apiFetch,
  formatRelativeTime,
  resolveMediaUrl,
  STATUS_BADGE_MAP,
} from '../../../../shared/web-ui/client-helpers.ts';
import type { EnrichedHotspot } from '../../../../shared/web-ui/useCleanSpotWorkspace.ts';
import {
  CameraIcon,
  CheckCircleIcon,
  DustbinIcon,
  MapPinIcon,
  ShieldAlertIcon,
} from '../../../../shared/web-ui/Icons.tsx';

export function OverviewTab({
  locale,
  reports,
  tasks,
  hotspots,
  cleanliness,
  mapsConfigured,
  onNavigateTab,
}: {
  locale: SupportedLocale;
  reports: Report[];
  tasks: CleanupTask[];
  hotspots: EnrichedHotspot[];
  cleanliness: CleanlinessScore | null;
  mapsConfigured: boolean;
  aiVisionConfigured: boolean;
  onNavigateTab: (tab: string) => void;
}) {
  const dict = getLocaleDictionary(locale);
  const [selectedReport, setSelectedReport] = useState<Report | null>(reports[0] ?? null);
  const [detail, setDetail] = useState<{
    cleanupTask: CleanupTask | null;
    evidence: CleanupEvidence[];
    verification: CleanupVerification | null;
    history: ReportStatusHistoryEntry[];
  } | null>(null);

  useEffect(() => {
    if (!selectedReport && reports[0]) {
      setSelectedReport(reports[0]);
    }
  }, [reports, selectedReport]);

  useEffect(() => {
    if (!selectedReport) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    void apiFetch<{
      cleanupTask: CleanupTask | null;
      evidence: CleanupEvidence[];
      verification: CleanupVerification | null;
      history: ReportStatusHistoryEntry[];
    }>(`/api/v1/reports/${encodeURIComponent(selectedReport.id)}`).then((res) => {
      if (!cancelled && res.ok && res.data) {
        setDetail(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedReport]);

  const openCleanups = tasks.filter((t) => t.status === 'open').length;
  const completedCount = reports.filter((r) => r.status === 'COMPLETED').length;
  const hazardousCount = reports.filter((r) => r.escalatedToAuthority).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="cs-grid-4">
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Google Map Dustbins</span>
          <span className="cs-kpi-value">{reports.length}</span>
          <span className="cs-kpi-foot">Real geo-tagged reports</span>
        </div>
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Verified Cleanups</span>
          <span className="cs-kpi-value">{completedCount}</span>
          <span className="cs-kpi-foot">Before & after approved</span>
        </div>
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Open Safe Tasks</span>
          <span className="cs-kpi-value">{openCleanups}</span>
          <span className="cs-kpi-foot">Ready for volunteers</span>
        </div>
        <div className="cs-kpi-card">
          <span className="cs-kpi-label">Authority Escalations</span>
          <span className="cs-kpi-value">{hazardousCount}</span>
          <span className="cs-kpi-foot">Hazardous / urgent queue</span>
        </div>
      </div>

      <div className="cs-split-main">
        <div className="cs-card">
          <div className="cs-card-header">
            <div>
              <h2 className="cs-display" style={{ margin: 0, fontSize: '1.85rem' }}>
                {dict.nav.map} — DUSTBIN RADAR
              </h2>
              <p className="cs-card-subtitle">
                Every waste report appears on Google Maps as a Dustbin pin. Click any Dustbin to inspect evidence.
              </p>
            </div>
            <button type="button" className="cs-btn cs-btn-accent cs-btn-sm" onClick={() => onNavigateTab('report')}>
              <CameraIcon size={14} /> Drop Dustbin Pin
            </button>
          </div>

          <HotspotMap
            reports={reports}
            selectedReportId={selectedReport?.id}
            onSelectReport={(r) => setSelectedReport(r)}
            mapsConfigured={mapsConfigured}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {selectedReport ? (
            <div className="cs-card">
              <div className="cs-card-header">
                <div>
                  <h3 className="cs-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <DustbinIcon size={17} />
                    {WASTE_CATEGORY_METADATA[selectedReport.wasteCategory].label}
                  </h3>
                  <p className="cs-card-subtitle">
                    <MapPinIcon size={12} /> {selectedReport.address} · {formatRelativeTime(selectedReport.createdAt)}
                  </p>
                </div>
                <span className={`cs-badge cs-badge-${STATUS_BADGE_MAP[selectedReport.status].tone}`}>
                  {STATUS_BADGE_MAP[selectedReport.status].label}
                </span>
              </div>

              {selectedReport.images?.[0] && (
                <img
                  src={resolveMediaUrl(selectedReport.images[0].storagePath)}
                  alt={selectedReport.address}
                  className="cs-img-frame"
                />
              )}

              <p style={{ margin: '12px 0', fontSize: '0.88rem', lineHeight: 1.5 }}>
                {selectedReport.description}
              </p>

              <div
                className={`cs-alert ${
                  selectedReport.hazardLevel === 'hazardous_authority_only' ? 'cs-alert-danger' : 'cs-alert-warn'
                }`}
                style={{ marginBottom: 12 }}
              >
                <ShieldAlertIcon size={17} />
                <div style={{ fontSize: '0.8rem' }}>
                  <strong>Safety Protocol:</strong>{' '}
                  {WASTE_CATEGORY_METADATA[selectedReport.wasteCategory].safetyWarning}
                </div>
              </div>

              {detail?.verification?.certificateCode && (
                <div className="cs-alert cs-alert-success" style={{ marginBottom: 12 }}>
                  <CheckCircleIcon size={17} />
                  <div style={{ fontSize: '0.82rem' }}>
                    <strong>Verified Clean:</strong> Certificate{' '}
                    <span className="cs-mono">{detail.verification.certificateCode}</span>
                  </div>
                </div>
              )}

              {detail?.history && detail.history.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', opacity: 0.6, marginBottom: 6 }}>
                    Audit Timeline
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {detail.history.map((h) => (
                      <div
                        key={h.id}
                        style={{
                          fontSize: '0.78rem',
                          background: '#f8f9fa',
                          padding: '6px 10px',
                          borderRadius: 8,
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span>
                          <strong>{h.toStatus}</strong> — {h.reason}
                        </span>
                        <span style={{ opacity: 0.65, whiteSpace: 'nowrap' }}>{formatRelativeTime(h.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="cs-card">
              <h3 className="cs-card-title">No Waste Reports Selected</h3>
              <p className="cs-card-subtitle" style={{ marginTop: 6 }}>
                Report a waste hotspot to drop the first Dustbin marker on Google Maps.
              </p>
            </div>
          )}

          <CleanlinessScoreCard score={cleanliness} />
        </div>
      </div>

      {hotspots.length > 0 && (
        <div className="cs-card">
          <div className="cs-card-header">
            <div>
              <h3 className="cs-card-title">Hotspot Recurrence Predictions</h3>
              <p className="cs-card-subtitle">Automated risk scoring from real submitted reports</p>
            </div>
            <span className="cs-badge cs-badge-yellow">{hotspots.length} Zones</span>
          </div>
          <div className="cs-grid-3">
            {hotspots.map((hs) => (
              <div
                key={hs.id}
                style={{
                  border: '1px solid rgba(23,30,25,0.12)',
                  borderRadius: 12,
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="cs-mono" style={{ fontWeight: 700, fontSize: '0.82rem' }}>
                    {hs.centerLatitude.toFixed(4)}, {hs.centerLongitude.toFixed(4)}
                  </span>
                  <span className={`cs-badge ${hs.prediction.riskBand === 'high' ? 'cs-badge-red' : 'cs-badge-amber'}`}>
                    {hs.prediction.riskBand} ({Math.round(hs.prediction.recurrenceRiskScore * 100)}%)
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', opacity: 0.75 }}>{hs.prediction.rationale}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
